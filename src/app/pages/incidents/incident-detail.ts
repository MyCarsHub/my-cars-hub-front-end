import { PaidByBadge } from '../../components/paid-by/paid-by-badge';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { BackLink } from '../../components/core/back-link/back-link';
import { Button } from '../../components/core/button/button';
import { DetailLoading } from '../../components/core/detail-loading/detail-loading';
import { DockStore, offerDockAction } from '../../components/core/dock/dock.store';
import { Icon } from '../../components/core/icon/icon';
import { LoadFailed } from '../../components/core/load-failed/load-failed';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { DetailActions } from '../../components/core/detail-actions/detail-actions';
import { vehicleLine } from '../../utils/display-format';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { BannerInView } from '../../components/alert-banner/banner-in-view';
import {
  VehicleSummary,
  VehicleSummaryChip,
} from '../../components/vehicles/vehicle-summary-chip/vehicle-summary-chip';
import { ownedErrors } from '../../services/http-errors.context';
import { RecordWrites } from '../../services/record-write';
import { routeIds } from '../../services/route-ids';
import { UiNext } from '../../services/ui-next.service';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { VehicleIncidentsService } from '../../services/vehicle-incidents.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { formatBRL } from '../../types/dashboard.types';
import type { Vehicle } from '../../types/vehicle.types';
import { fullDate } from '../../utils/owners-view';
import { RentalVisit } from '../../services/rental-visit';
import { IncidentDetailBoard } from './detail/incident-detail-board';
import { IncidentDocumentsCard } from './incident-documents-card';
import { IncidentStatusCard } from './incident-status-card';
import { incidentRights } from './incident-rights';
import { INCIDENT_WRITES, incidentName } from './incident-words';
import {
  INCIDENT_FAULT_PARTY_META,
  INCIDENT_RESOLUTION_META,
  VehicleIncident,
} from '../../types/vehicle-incident.types';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { PlatePipe } from '../../pipes/plate.pipe';

/**
 * Ficha completa de um sinistro — a ÚNICA tela que mostra os dados do terceiro
 * envolvido, porque é a única leitura deliberada de um sinistro específico (o
 * backend os mantém fora da listagem por decisão de LGPD; não os reintroduza).
 *
 * O avanço das duas máquinas de estado vive em `IncidentStatusCard`, que é quem
 * conhece as transições válidas e os campos que cada uma exige.
 */
@Component({
  selector: 'app-incident-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PlatePipe,
    PersonNamePipe,
    BackLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    DetailActions,
    AlertBanner,
    BannerInView,
    VehicleSummaryChip,
    IncidentStatusCard,
    IncidentDocumentsCard,
    PaidByBadge,
    Button,
    DetailLoading,
    Icon,
    IncidentDetailBoard,
    LoadFailed,
    StatusChip,
  ],
  templateUrl: './incident-detail.html',
})
export class IncidentDetail implements OnInit {
  private readonly incidentsService = inject(VehicleIncidentsService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly driverService = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly dock = inject(DockStore);
  protected readonly next = inject(UiNext).on;
  protected readonly can = incidentRights();

  protected readonly incident = signal<VehicleIncident | null>(null);
  protected readonly car = signal<Vehicle | null>(null);
  protected readonly vehicle = computed<VehicleSummary | null>(() => this.car());
  /** O carro, embaixo do título do menu de ações. */
  protected readonly vehicleLine = computed(() => vehicleLine(this.vehicle()));
  protected readonly driverName = signal<string | null>(null);
  protected readonly loading = signal(false);
  /** Falha de carga — substitui o corpo da página. */
  protected readonly error = signal<string | null>(null);
  /** Falha de uma ação tomada aqui (exclusão). */
  protected readonly actionError = signal<string | null>(null);

  protected readonly deleteOpen = signal(false);
  protected readonly deleting = signal(false);

  protected readonly faultPartyLabel = computed(() => {
    const party = this.incident()?.atFaultParty;
    return party ? INCIDENT_FAULT_PARTY_META[party] : '—';
  });

  /** `true` quando há qualquer dado de terceiro — o bloco só existe se houver. */
  protected readonly hasThirdParty = computed(() => {
    const i = this.incident();
    if (!i) return false;
    return Boolean(i.thirdPartyName || i.thirdPartyDocument || i.thirdPartyPhone || i.thirdPartyPlate);
  });

  protected readonly title = computed(() => {
    const i = this.incident();
    if (!this.next()) return 'Sinistro';
    return i ? `${i.incidentTypeLabel}, ${fullDate(i.occurredAt).slice(0, 5)}` : 'Sinistro';
  });
  protected readonly status = computed(() => {
    const status = this.incident()?.resolutionStatus;
    return status ? INCIDENT_RESOLUTION_META[status] : null;
  });

  private readonly steps = viewChild(IncidentStatusCard);
  /** A ação laranja da página: existe enquanto o carro ainda não teve desfecho. */
  protected readonly canResolve = computed(
    () => this.next() && !this.loading() && !this.error() && (this.steps()?.canResolve() ?? false),
  );

  /** O endereço pode ir de um sinistro para outro sem recriar a página: nada do primeiro age no segundo. */
  private readonly visit = new RentalVisit();
  private readonly writes = new RecordWrites(this.visit);

  constructor() {
    this.visit.startsOver(
      this.incident, this.car, this.driverName, this.loading, this.error, this.actionError, this.deleteOpen, this.deleting,
    );
    offerDockAction('Marcar resolvido', () => this.canResolve(), () => this.resolve(), 'check');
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
    void this.router.navigate(['/sinistros']);
  }

  protected resolve(): void {
    this.steps()?.resolve();
  }

  private load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.incidentsService.getOne(id, this.next() ? ownedErrors() : undefined).pipe(this.visit.whileOpen()).subscribe({
      next: (incident) => {
        this.incident.set(incident);
        this.loading.set(false);
        this.loadVehicle(incident.vehicleId);
        if (incident.driverId) this.loadDriver(incident.driverId);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.apiErrors.messageFor(err, 'Sinistro não encontrado.'));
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

  private loadDriver(id: string): void {
    this.driverService.getOne(id).pipe(this.visit.whileOpen()).subscribe({
      next: (d) => this.driverName.set(d.name),
      error: () => this.driverName.set(null),
    });
  }

  /**
   * O card de status já devolve o sinistro inteiro — tanto depois de uma
   * transição quanto depois da recarga que segue um conflito de trava otimista.
   * Nada de um GET a mais aqui.
   */
  protected onStatusChanged(updated: VehicleIncident): void {
    this.incident.set(updated);
  }

  protected askDelete(): void {
    this.deleteOpen.set(true);
  }

  protected cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteOpen.set(false);
  }

  protected confirmDelete(): void {
    const incident = this.incident();
    if (!incident || this.deleting()) return;
    this.actionError.set(null);
    this.deleting.set(true);
    this.incidentsService.remove(incident.id, ownedErrors()).pipe(this.writes.answer(incidentName(incident.occurredAt), INCIDENT_WRITES.remove)).subscribe({
      next: () => {
        this.notifications.success('Sinistro removido.');
        this.router.navigate(['/sinistros']);
      },
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        this.deleteOpen.set(false);
        this.actionError.set(this.writes.failure(err, INCIDENT_WRITES.remove));
      },
    });
  }

  protected formatDateTime(iso: string | null | undefined): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  /** Valores trafegam em CENTAVOS — sempre pelo utilitário do projeto. */
  protected formatCurrency(cents: number | null | undefined): string {
    if (cents == null) return '—';
    return formatBRL(cents);
  }
}
