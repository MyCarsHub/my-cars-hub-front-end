import { PaidByBadge } from '../../components/paid-by/paid-by-badge';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Observable } from 'rxjs';
import { BackLink } from '../../components/core/back-link/back-link';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { DetailActions } from '../../components/core/detail-actions/detail-actions';
import { DetailLoading } from '../../components/core/detail-loading/detail-loading';
import { Icon } from '../../components/core/icon/icon';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { vehicleLine } from '../../utils/display-format';
import {
  VehicleSummary,
  VehicleSummaryChip,
} from '../../components/vehicles/vehicle-summary-chip/vehicle-summary-chip';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BannerInView } from '../../components/alert-banner/banner-in-view';
import {
  ConcludeMaintenanceDialog,
  isInputRejection,
} from './components/conclude-maintenance-dialog/conclude-maintenance-dialog';
import { MaintenanceDocumentsCard } from './maintenance-documents-card';
import { AccessService } from '../../services/access.service';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { MaintenancesService } from '../../services/maintenances.service';
import { VehiclesService } from '../../services/vehicles.service';
import { ownedErrors } from '../../services/http-errors.context';
import { RecordWrites, type WriteWords } from '../../services/record-write';
import { routeIds } from '../../services/route-ids';
import { UiNext } from '../../services/ui-next.service';
import {
  MAINTENANCE_STATUS_OPTIONS,
  MAINTENANCE_TYPE_OPTIONS,
  Maintenance,
  MaintenanceStatus,
} from '../../types/maintenance.types';
import type { Vehicle } from '../../types/vehicle.types';
import { licensingBadge } from '../../utils/status-maps';
import { RentalVisit } from '../../services/rental-visit';
import { titleSize } from '../../utils/title-size';
import { MaintenanceDetailBoard } from './detail/maintenance-detail-board';
import { formatQuantity } from './maintenance-cost';
import { maintenanceRights } from './maintenance-rights';
import { MAINTENANCE_WRITES, maintenanceName } from './maintenance-words';

/** Transições de status disponíveis (backend: `/conclude`, `/cancel`). */
type MaintenanceTransition = 'conclude' | 'cancel';

/** Status a partir dos quais o backend aceita concluir/cancelar. */
const TRANSITIONABLE: readonly MaintenanceStatus[] = ['SCHEDULED', 'IN_PROGRESS'];

@Component({
  selector: 'app-maintenance-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BackLink,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    ConcludeMaintenanceDialog,
    DetailActions,
    DataListMenuItem,
    Icon,
    VehicleSummaryChip,
    AlertBanner,
    BannerInView,
    MaintenanceDocumentsCard,
    PaidByBadge,
    LoadFailed,
    MaintenanceDetailBoard,
    DetailLoading,
    StatusChip,
  ],
  templateUrl: './maintenance-detail.html',
})
export class MaintenanceDetail implements OnInit {
  private readonly maintenancesService = inject(MaintenancesService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly access = inject(AccessService);
  protected readonly can = maintenanceRights();
  protected readonly next = inject(UiNext).on;

  protected readonly item = signal<Maintenance | null>(null);
  protected readonly editLink = computed(() => {
    const id = this.item()?.id;
    return id && this.can.edit() ? ['/manutencoes', id, 'editar'] : null;
  });
  protected readonly seesCost = computed(() => this.access.canSee('EXPENSES'));
  protected readonly car = signal<Vehicle | null>(null);
  protected readonly vehicle = computed<VehicleSummary | null>(() => this.car());
  /** O carro, embaixo do título do menu de ações. */
  protected readonly vehicleLine = computed(() => vehicleLine(this.vehicle()));
  /** A descrição comprida para em 3 linhas no título; inteira, ela fica em "Serviço". */
  protected readonly titleSize = computed(() => (this.next() ? titleSize(this.item()?.description ?? '') : ''));
  protected readonly loading = signal(false);
  /** Load failure — replaces the page body. */
  protected readonly error = signal<string | null>(null);
  /** Failure of the delete action — inline banner above the summary. */
  protected readonly actionError = signal<string | null>(null);

  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);

  /** Transição pendente de confirmação. */
  protected readonly pendingAction = signal<MaintenanceTransition | null>(null);
  protected readonly actionBusy = signal(false);
  /**
   * Recusa da leitura pelo backend (400/422). Fica DENTRO do diálogo, que
   * permanece aberto com o valor digitado — no mobile os botões ficam no fim de
   * uma página longa e o banner cairia fora da tela.
   */
  protected readonly concludeError = signal<string | null>(null);

  protected readonly concludeOpen = computed(() => this.pendingAction() === 'conclude');
  protected readonly cancelOpen = computed(() => this.pendingAction() === 'cancel');

  /**
   * Concluir/cancelar só existem para `SCHEDULED` / `IN_PROGRESS` — qualquer
   * outro status volta 409 no backend, então os botões somem.
   */
  protected readonly canTransition = computed(() => {
    const s = this.item()?.status;
    return s != null && TRANSITIONABLE.includes(s) && this.can.change();
  });

  /** Leitura sugerida: a real do veículo quando carregada, senão a já gravada. */
  protected readonly concludeDefault = computed(
    () => this.vehicle()?.hodometer ?? this.item()?.hodometerReading ?? null,
  );

  protected readonly vehicleHodometer = computed(() => this.vehicle()?.hodometer ?? null);

  protected readonly concludeLabel = computed(() => {
    const m = this.item();
    return m ? m.description : '';
  });

  protected readonly typeInfo = computed(() => {
    const t = this.item()?.type;
    return MAINTENANCE_TYPE_OPTIONS.find((o) => o.value === t) ?? null;
  });
  protected readonly statusInfo = computed(() => {
    const s = this.item()?.status;
    return MAINTENANCE_STATUS_OPTIONS.find((o) => o.value === s) ?? null;
  });

  protected readonly nextBadge = computed(() => {
    const iso = this.item()?.nextServiceDate;
    if (!iso) return null;
    const badge = licensingBadge(iso);
    // Only surface urgency states for the "próxima manutenção" chip — "Em dia"
    // is redundant next to the plain date.
    if (badge.label !== 'Vencido' && !badge.label.startsWith('Vence em')) return null;
    if (!this.next()) return badge;
    const near = { 'Vence em 0 dias': 'Vence hoje', 'Vence em 1 dias': 'Vence amanhã' }[badge.label];
    return near ? { ...badge, label: near } : badge;
  });

  /** O endereço pode ir de uma manutenção para outra sem recriar a página: nada da primeira age na segunda. */
  private readonly visit = new RentalVisit();
  private readonly writes = new RecordWrites(this.visit);

  constructor() {
    this.visit.startsOver(
      this.item, this.car, this.loading, this.error, this.actionError, this.deleteOpen, this.deleting,
      this.pendingAction, this.actionBusy, this.concludeError,
    );
  }

  ngOnInit(): void {
    routeIds(this.route).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((id) => {
      this.visit.leave();
      if (id) this.load(id);
    });
  }

  protected retry(): void {
    this.load(this.route.snapshot.paramMap.get('id') ?? '');
  }

  protected leave(): void {
    void this.router.navigate(['/manutencoes']);
  }

  private load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.maintenancesService.getOne(id, this.next() ? ownedErrors() : undefined).pipe(this.visit.whileOpen()).subscribe({
      next: (m) => {
        this.item.set(m);
        this.loading.set(false);
        this.loadVehicle(m.vehicleId);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.apiErrors.messageFor(err, 'Manutenção não encontrada.'));
        this.loading.set(false);
      },
    });
  }

  private loadVehicle(id: string): void {
    // A foto só entra no visual novo; o de hoje faz o mesmo pedido de sempre.
    const read = this.next() ? this.vehiclesService.getOne(id, { includePhoto: true }) : this.vehiclesService.getOne(id);
    read.pipe(this.visit.whileOpen()).subscribe({
      next: (v) => this.car.set(v),
      error: () => this.car.set(null),
    });
  }

  protected askDelete(): void {
    this.deleteOpen.set(true);
  }
  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
  }
  protected confirmDelete(): void {
    const m = this.item();
    if (!m || this.deleting()) return;
    this.actionError.set(null);
    this.deleting.set(true);
    this.maintenancesService.remove(m.id, ownedErrors()).pipe(this.writes.answer(maintenanceName(m.description), MAINTENANCE_WRITES.remove)).subscribe({
      next: () => {
        this.notifications.success('Manutenção removida.');
        this.router.navigate(['/manutencoes']);
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        this.actionError.set(this.writes.failure(err, MAINTENANCE_WRITES.remove));
      },
    });
  }

  protected askConclude(): void {
    this.concludeError.set(null);
    this.pendingAction.set('conclude');
  }

  protected askCancel(): void {
    this.pendingAction.set('cancel');
  }

  protected closeActionDialog(): void {
    if (this.actionBusy()) return;
    this.pendingAction.set(null);
    this.concludeError.set(null);
  }

  protected confirmConclude(hodometerReading: number): void {
    const m = this.item();
    if (!m || this.actionBusy()) return;
    this.concludeError.set(null);
    this.runTransition(
      this.maintenancesService.conclude(m.id, { hodometerReading }, ownedErrors()),
      m,
      'Manutenção concluída.',
      MAINTENANCE_WRITES.conclude,
      // 400/422 = leitura recusada; corrigível no próprio campo do diálogo.
      (message) => this.concludeError.set(message),
    );
  }

  protected confirmCancel(): void {
    const m = this.item();
    if (!m || this.actionBusy()) return;
    this.runTransition(
      this.maintenancesService.cancel(m.id, ownedErrors()),
      m,
      'Manutenção cancelada.',
      MAINTENANCE_WRITES.cancel,
    );
  }

  /**
   * Ao contrário do delete, a transição mantém o usuário na tela: o registro
   * continua existindo e o novo status precisa ficar visível aqui mesmo.
   *
   * @param onFieldError Quando informado e o backend recusar a ENTRADA (400/422),
   * o diálogo permanece aberto com o valor digitado e a mensagem é renderizada
   * dentro dele. Os demais erros (409 de status, 404, 5xx) fecham e vão para o
   * banner — não há o que corrigir no campo.
   */
  private runTransition(
    request: Observable<Maintenance>,
    { description }: Maintenance,
    successMessage: string,
    words: WriteWords,
    onFieldError?: (message: string) => void,
  ): void {
    this.actionError.set(null);
    this.actionBusy.set(true);
    request.pipe(this.writes.answer(maintenanceName(description), words)).subscribe({
      next: (updated) => {
        this.actionBusy.set(false);
        this.pendingAction.set(null);
        this.concludeError.set(null);
        this.item.set(updated);
        this.notifications.success(successMessage);
      },
      error: (err: HttpErrorResponse) => {
        this.actionBusy.set(false);
        const message = this.writes.failure(err, words);
        if (onFieldError && isInputRejection(err)) {
          onFieldError(message);
          return;
        }
        this.pendingAction.set(null);
        this.actionError.set(message);
      },
    });
  }

  protected formatDate(iso: string | null | undefined): string {
    if (!iso) return '—';
    if (iso.length === 10) return new Date(iso + 'T00:00:00').toLocaleDateString('pt-BR');
    return new Date(iso).toLocaleDateString('pt-BR');
  }

  protected formatNumber(n: number | null | undefined): string {
    if (n == null) return '—';
    return new Intl.NumberFormat('pt-BR').format(n);
  }

  /**
   * Subtotal das peças. Soma os `totalCents` que o backend já gravou (coluna gerada) —
   * não recalcula `quantity * unitPrice` no cliente, para não arriscar divergir do
   * número exibido como total.
   */
  /**
   * Peças da manutenção, normalizadas. O tipo já garante a lista, mas uma resposta
   * de backend anterior à V64 não traz a chave — `?? []` evita quebrar a tela nesse
   * intervalo de deploy.
   */
  protected readonly costItems = computed(() => this.item()?.items ?? []);

  protected readonly itemsTotalCents = computed(() =>
    this.costItems().reduce((sum, it) => sum + (it.totalCents ?? 0), 0),
  );

  /** Quantidade fracionária em pt-BR (`3.5` → `"3,5"`). */
  protected readonly formatQuantity = formatQuantity;

  protected formatCurrency(cents: number | null | undefined): string {
    if (cents == null) return '—';
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(cents / 100);
  }
}
