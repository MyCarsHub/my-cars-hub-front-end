import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  WritableSignal,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { distinctUntilChanged, map, skip, startWith } from 'rxjs';
import { BackLink } from '../../components/core/back-link/back-link';
import { DetailActions } from '../../components/core/detail-actions/detail-actions';
import { DockBack } from '../../components/core/dock/dock.store';
import { Icon } from '../../components/core/icon/icon';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { DataListMenuItem } from '../../components/lists/data-list/data-list-menu-item';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { BottomSheet } from '../../components/core/bottom-sheet/bottom-sheet';
import { injectSavedMoment } from '../../components/core/result-sheet/saved-moment';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BannerInView } from '../../components/alert-banner/banner-in-view';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { VehicleSummary } from '../../components/vehicles/vehicle-summary-chip/vehicle-summary-chip';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { ownedErrors } from '../../services/http-errors.context';
import { UiNext } from '../../services/ui-next.service';
import { Fine } from '../../types/fine.types';
import type { Vehicle } from '../../types/vehicle.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { RentalVisit } from '../../services/rental-visit';
import { FineOriginCard } from './fine-origin-card';
import { FineUnlistedCard } from './lookup/fine-unlisted-card';
import { FineLinksCard } from './fine-links-card';
import { FineResponsibilitySheet } from './responsibility/fine-responsibility-sheet';
import { FineDetailTiles } from './detail/fine-detail-tiles';
import { FineNextStep } from './detail/fine-next-step';
import { FineTimeline } from './detail/fine-timeline';
import { FineAppealSheet } from './detail/fine-appeal-sheet';
import { FineAppealsCard } from './detail/fine-appeals-card';
import { canFileAppeal } from './detail/fine-appeal-model';
import { FineDeleteSheet } from './detail/fine-delete-sheet';
import { FinePaySheet } from './detail/fine-pay-sheet';
import { mayAct } from './detail/fine-reader-view';
import { fineRights } from './fine-rights';
import { FINE_DETAIL_ACTION_QUERY } from './fine-row';
import { RecordWrites, clip } from '../../services/record-write';
import { fineLoadFallback, fineName } from './fine-write';
import { nationalPhone } from '../../utils/phone-mask';
import { finePaid } from './fine-moment';
import { driverChargeRow, fineDriverId } from './responsibility/fine-responsibility';
import { fineBoardStatus } from './detail/fine-board-model';
import { FineDetailBoard } from './detail/fine-detail-board';
import { FineDetailLoading } from './detail/fine-detail-loading';
import {
  FineNextAction,
  fineStatusChip,
  fineSubtitle,
  fineTimeline,
} from './detail/fine-detail-model';

/**
 * Detalhe da multa (canvas "Multas: redesenho (15/12)", MultRedDetalhe): voltar em laranja,
 * título com a infração e um chip, só o ⋮ no topo (Editar, Recorrer, Marcar como paga,
 * Excluir); cartões Valor / quem paga / Pontos; Resumo, Próximo passo, Histórico e Origem.
 * No celular o Próximo passo vem primeiro, depois o Histórico.
 */
/** `?acao=cobrar` numa multa que já tem cobrança viva ao motorista. */
export const FINE_CHARGE_EXISTS = 'Já existe uma cobrança para esta multa.';

@Component({
  selector: 'app-fine-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BackLink,
    DataListMenuItem,
    DetailActions,
    DockBack,
    FineDeleteSheet,
    FinePaySheet,
    FineDetailBoard,
    FineDetailLoading,
    Icon,
    LoadFailed,
    RouterLink,
    FormsModule,
    NgTemplateOutlet,
    DefaultPageLayout,
    ConfirmDialog,
    ActionsMenu,
    BottomSheet,
    StatusChip,
    AlertBanner,
    BannerInView,
    FineOriginCard,
    FineUnlistedCard,
    FineLinksCard,
    FineResponsibilitySheet,
    FineDetailTiles,
    FineNextStep,
    FineTimeline,
    FineAppealSheet,
    FineAppealsCard,
  ],
  templateUrl: './fine-detail.html',
})
export class FineDetail implements OnInit {
  private readonly finesService = inject(FinesService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly driverService = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  protected readonly next = inject(UiNext).on;
  protected readonly can = fineRights();
  protected readonly today = todayInBusinessTz();

  protected readonly fine = signal<Fine | null>(null);
  protected readonly car = signal<Vehicle | null>(null);
  protected readonly vehicle = computed<VehicleSummary | null>(() => this.car());
  protected readonly driverName = signal<string | null>(null);
  /** Quem o servidor cobra: o motorista do aluguel, que pode não ser o escrito na multa. */
  private readonly rentalDriverName = signal<string | null>(null);
  /** O WhatsApp de cada motorista lido, pelo id. */
  private readonly phones = signal<Record<string, string | null>>({});
  protected readonly payerName = computed(() => {
    const f = this.fine();
    return f && fineDriverId(f) !== f.driverId ? this.rentalDriverName() : this.driverName();
  });
  protected readonly loading = signal(false);
  /** Load failure — replaces the page body. */
  protected readonly error = signal<string | null>(null);
  /** Failure of an action taken from the page itself (delete). */
  protected readonly actionError = signal<string | null>(null);
  /**
   * Failure of the "mark as paid" action. Lives in its own signal because it must
   * render INSIDE the pay sheet — a page-level banner sits behind the overlay.
   */
  protected readonly payError = signal<string | null>(null);

  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);

  protected readonly payOpen = signal(false);
  protected readonly paying = signal(false);
  protected readonly payDate = signal('');
  private readonly paySheet = viewChild<{ requestClose(force?: boolean): void }>('paySheet');

  /** FEAT-0658 — folha "Quem paga" aberta, e em que passo começa. */
  protected readonly responsibilitySheet = signal<'pick' | 'charge' | null>(null);
  protected readonly appealOpen = signal(false);

  protected readonly statusChip = computed(() => {
    const f = this.fine();
    if (!f) return null;
    return this.next() ? fineBoardStatus(f, this.today) : fineStatusChip(f.status);
  });
  protected readonly subtitle = computed(() => {
    const f = this.fine();
    if (this.next()) {
      const car = this.car();
      return car ? [formatPlate(car.plate), formatVehicleLabel(car.brand, car.model)].filter(Boolean).join(', ') : '';
    }
    return f ? fineSubtitle(f) : '';
  });
  protected readonly shortName = computed(() => clip(this.fine()?.description ?? ''));
  /** Nome comprido (visual novo): menor no celular e no máximo 3 linhas; inteiro em "A infração". */
  protected readonly titleSize = computed(() => {
    const length = this.next() ? (this.fine()?.description.length ?? 0) : 0;
    if (length <= 36) return '';
    return `[&_h1]:line-clamp-3 ${length > 54 ? 'max-lg:[&_h1]:text-2xl' : 'max-lg:[&_h1]:text-head-name'}`;
  });
  protected readonly timeline = computed(() => {
    const f = this.fine();
    return f ? fineTimeline(f, this.payerName(), this.can.seesCharges()) : [];
  });
  protected readonly canMarkAsPaid = computed(() => {
    const s = this.fine()?.status;
    return (s === 'PENDING' || s === 'CONTESTED') && this.can.pay();
  });
  /** Recorrer: o servidor aceita multa não cancelada sem outro recurso aguardando (V211). */
  protected readonly canAppeal = computed(() => {
    const f = this.fine();
    return !!f && this.can.change() && canFileAppeal(f);
  });
  protected readonly hasAppeals = computed(() => (this.fine()?.appeals?.length ?? 0) > 0);

  /** O endereço pode ir de uma multa para outra sem recriar a página: nada da primeira age na segunda. */
  private readonly visit = new RentalVisit();
  private readonly celebrate = injectSavedMoment();
  private readonly writes = new RecordWrites(this.visit);

  constructor() {
    this.visit.startsOver(
      this.fine, this.car, this.driverName, this.rentalDriverName, this.loading, this.error, this.actionError,
      this.payError, this.deleteOpen, this.deleting, this.payOpen, this.paying, this.payDate, this.appealOpen,
      this.responsibilitySheet, this.phones,
    );
  }

  ngOnInit(): void {
    const first = this.route.snapshot.paramMap.get('id');
    if (first) this.load(first);
    this.route.paramMap
      ?.pipe(
        map((params) => params.get('id')),
        startWith(first),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => {
        this.visit.leave();
        if (id) this.load(id);
      });
  }

  protected retry(): void {
    this.load(this.route.snapshot.paramMap.get('id') ?? '');
  }

  protected leave(): void {
    void this.router.navigate(['/multas']);
  }

  private load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.finesService.getOne(id, this.next() ? ownedErrors() : undefined).pipe(this.visit.whileOpen()).subscribe({
      next: (f) => {
        this.fine.set(f);
        this.loading.set(false);
        this.runActionFromUrl(f);
        this.loadVehicle(f.vehicleId);
        this.loadDrivers(f);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.apiErrors.messageFor(err, fineLoadFallback(err)));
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

  /** O nome do motorista da multa e, quando é outro, o do aluguel (é ele quem recebe a cobrança). */
  private loadDrivers(f: Fine): void {
    if (f.driverId) this.loadDriver(f.driverId, this.driverName);
    const payer = fineDriverId(f);
    if (payer && payer !== f.driverId) this.loadDriver(payer, this.rentalDriverName);
  }

  private loadDriver(id: string, name: WritableSignal<string | null>): void {
    this.driverService.getOne(id, ownedErrors()).pipe(this.visit.whileOpen()).subscribe({
      next: (d) => {
        name.set(d.name);
        this.phones.update((known) => ({ ...known, [id]: nationalPhone(d.contact?.phone) }));
      },
      error: () => name.set(null),
    });
  }

  /**
   * A lista abre o detalhe já na ação (`?acao=cobrar` / `?acao=paga`, FINE_DETAIL_ACTION_QUERY).
   * Abre a folha certa e tira o parâmetro com `replaceUrl`: voltar ou recarregar não reabre.
   * Multa que já não aceita a ação (paga, cobrança viva) só perde o parâmetro.
   */
  private runActionFromUrl(f: Fine): void {
    const q = FINE_DETAIL_ACTION_QUERY;
    const action = this.route.snapshot.queryParamMap?.get(q.param);
    if (!action) return;
    if (action === q.charge && f.status === 'PENDING' && this.can.decide()) {
      const kind = driverChargeRow(f).kind;
      if (kind === 'offer' || kind === 'ended') this.responsibilitySheet.set('charge');
      // O ⋮ da lista não sabe da cobrança (o item não a traz): avisa em vez de abrir outra.
      else if (kind === 'charged') this.notifications.info(FINE_CHARGE_EXISTS);
      else this.responsibilitySheet.set('pick');
    } else if (action === q.paid && this.canMarkAsPaid()) {
      this.openPay();
    }
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [q.param]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** O botão do Próximo passo. */
  protected onNextAction(action: FineNextAction): void {
    const f = this.fine();
    if (!f || !mayAct(action, this.can)) return;
    switch (action) {
      case 'decide':
        this.responsibilitySheet.set('pick');
        return;
      case 'charge':
        this.responsibilitySheet.set('charge');
        return;
      case 'open-charge':
        if (f.driverCharge) this.router.navigate(['/ajustes', f.driverCharge.id]);
        return;
      case 'pay':
        this.openPay();
        return;
    }
  }

  protected askDelete(): void {
    this.deleteOpen.set(true);
  }
  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
  }
  protected confirmDelete(): void {
    const f = this.fine();
    if (!f || this.deleting()) return;
    this.actionError.set(null);
    this.deleting.set(true);
    const words = { maybe: 'A multa pode ter sido excluída.', refused: 'Não foi possível excluir.' };
    this.finesService.remove(f.id, ownedErrors()).pipe(this.writes.answer(fineName(f), words)).subscribe({
      next: () => {
        this.notifications.success('Multa removida.');
        this.router.navigate(['/multas']);
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        this.actionError.set(this.writes.failure(err, words));
      },
    });
  }

  protected openPay(): void {
    this.payDate.set('');
    this.payError.set(null);
    this.payOpen.set(true);
  }
  protected closePay(): void {
    if (this.paying()) return;
    this.paySheet()?.requestClose();
  }
  protected onPayClosed(): void {
    this.payOpen.set(false);
    this.paying.set(false);
  }
  protected confirmPay(): void {
    const f = this.fine();
    if (!f || this.paying()) return;
    this.payError.set(null);
    this.paying.set(true);
    const words = {
      maybe: 'A multa pode ter sido marcada como paga.',
      refused: 'Não foi possível marcar como paga.',
    };
    this.finesService.pay(f.id, { paidDate: this.payDate() || undefined }).pipe(this.writes.answer(fineName(f), words)).subscribe({
      next: (updated) => {
        // `paying` fica até a folha sair (`onPayClosed`): um segundo toque pagaria de novo.
        this.fine.set(updated);
        if (!this.celebratePaid(updated)) this.notifications.success('Multa marcada como paga.');
        this.paySheet()?.requestClose(true);
      },
      error: (err: HttpErrorResponse) => {
        this.paying.set(false);
        // Sheet stays open so the message has somewhere visible to live.
        this.payError.set(this.writes.failure(err, words));
      },
    });
  }

  private celebratePaid(paid: Fine): boolean {
    const payer = fineDriverId(paid);
    const phone = payer ? this.phones()[payer] : null;
    const facts = { car: this.car(), driverName: this.payerName(), canMessage: !!phone };
    const stay = { then: () => undefined };
    const list = { go: () => this.router.navigate(['/multas']) };
    const message = { stay: () => void this.document.defaultView?.open(`https://wa.me/55${phone}`, '_blank', 'noopener') };
    const ways = phone ? { action: message, secondary: list } : { action: list, secondary: stay };
    return this.celebrate(() => finePaid(paid, facts), { ...ways, closed: stay });
  }

  /** As folhas salvaram: a multa volta do servidor como ficou. */
  protected onFineUpdated(updated: Fine): void {
    const before = this.fine();
    this.fine.set(updated);
    if (before && (updated.driverId !== before.driverId || fineDriverId(updated) !== fineDriverId(before))) {
      this.driverName.set(null);
      this.rentalDriverName.set(null);
      this.loadDrivers(updated);
    }
  }
}
