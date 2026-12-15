import { PaidByBadge } from '../../components/paid-by/paid-by-badge';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import {
  FilterChipGroup,
  FilterChipOption,
} from '../../components/filter-chip-group/filter-chip-group';
import { FilterButton, FilterSheet } from '../../components/core/filter-sheet/filter-sheet';
import { StatusChip } from '../../components/core/status-chip/status-chip';
import { isAutoFine } from '../../utils/fine-display';
import { FinesKpis } from './fines-kpis';
import { FineLookupCard } from './lookup/fine-lookup-card';
import { FineResponsibilityAsk } from './responsibility/fine-responsibility-ask';
import { FineResponsibilitySheet } from './responsibility/fine-responsibility-sheet';
import { fineDriverId } from './responsibility/fine-responsibility';
import { VehicleFineLookupCard } from './lookup/vehicle-fine-lookup-card';
import {
  FINE_SEVERITY_OPTIONS,
  FINE_SORT_OPTIONS,
  FINE_STATUS_OPTIONS,
  FineListItem,
  FineSeverity,
  FineStatus,
  FineSummary,
} from '../../types/fine.types';
import { VehicleListItem } from '../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';

/**
 * O chip "A decidir" (FEAT-0658) não é um status da multa: filtra `responsibilityPending=true`.
 * Mora na mesma fileira porque o canvas o põe lá, entre "Em aberto" e "Pagas".
 */
export const RESPONSIBILITY_PENDING_CHIP = 'RESPONSIBILITY_PENDING';
type StatusChipValue = FineStatus | '' | typeof RESPONSIBILITY_PENDING_CHIP;

/** Chips de status (prancha de 13/12 + Canceladas): o resto mora na folha "Filtros". */
const STATUS_CHIPS: readonly FilterChipOption<StatusChipValue>[] = [
  { value: '', label: 'Todas' },
  { value: 'PENDING', label: 'Em aberto' },
  { value: RESPONSIBILITY_PENDING_CHIP, label: 'A decidir' },
  { value: 'PAID', label: 'Pagas' },
  { value: 'CONTESTED', label: 'Recorridas' },
  // Fora da prancha, mas a tela antiga listava as canceladas: não se perde a capacidade.
  { value: 'CANCELED', label: 'Canceladas' },
];

const SEVERITY_CHIPS: readonly FilterChipOption<FineSeverity | ''>[] = FINE_SEVERITY_OPTIONS.map(
  (o) => ({ value: o.value, label: o.label }),
);

const DEFAULT_SORT = 'infraction_date_desc';

@Component({
  selector: 'app-fines-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    VehicleLabelPipe,
    FormsModule,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    ActionsMenu,
    AlertBanner,
    PaidByBadge,
    FilterChipGroup,
    FilterButton,
    FilterSheet,
    StatusChip,
    FinesKpis,
    FineLookupCard,
    VehicleFineLookupCard,
    FineResponsibilityAsk,
    FineResponsibilitySheet,
  ],
  templateUrl: './fines-list.html',
})
export class FinesList implements OnInit {
  private readonly finesService = inject(FinesService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly driverService = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);

  /**
   * When provided, the list is locked to a single vehicle: the vehicle filter dropdown
   * is hidden, filters are prefilled and the fleet-wide "Todos" option is disabled.
   * Used by the vehicle Gerência drill-down pages.
   */
  readonly vehicleIdPrefilter = input<string | undefined>(undefined);

  /** "A decidir · N" quando o resumo trouxe a contagem (FEAT-0658). */
  protected readonly statusChips = computed(() => {
    const n = this.pendingCount();
    return STATUS_CHIPS.map((c) =>
      c.value === RESPONSIBILITY_PENDING_CHIP && n !== null ? { ...c, label: `A decidir · ${n}` } : c,
    );
  });
  protected readonly severityChips = SEVERITY_CHIPS;
  protected readonly sortOptions = FINE_SORT_OPTIONS;

  protected readonly items = this.finesService.items;
  protected readonly loading = this.finesService.loading;
  protected readonly error = this.finesService.error;
  protected readonly page = this.finesService.page;
  protected readonly size = this.finesService.size;
  protected readonly total = this.finesService.total;

  protected readonly vehicles = signal<VehicleListItem[]>([]);
  protected readonly vehiclesById = computed(() => {
    const map = new Map<string, VehicleListItem>();
    for (const v of this.vehicles()) map.set(v.id, v);
    return map;
  });

  protected readonly vehicleFilter = signal<string>('');
  protected readonly statusFilter = signal<StatusChipValue>('');
  /** FEAT-0658 — `responsibilityPendingCount` do resumo; `null` até ele chegar. */
  protected readonly pendingCount = signal<number | null>(null);
  /** Primeiro nome do motorista na pergunta da linha; só busca quando há multa pendente. */
  private readonly driverNames = signal<ReadonlyMap<string, string>>(new Map());
  private driversRequested = false;
  /** Multa com a folha "Quem assume" aberta. */
  protected readonly deciding = signal<FineListItem | null>(null);
  protected readonly severityFilter = signal<FineSeverity | ''>('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly sort = signal<string>(DEFAULT_SORT);
  protected readonly pageSize = signal(20);

  /** Folha "Filtros": rascunho que só vale no Aplicar (como em Aluguéis). */
  protected readonly filtersOpen = signal(false);
  protected readonly draftVehicle = signal('');
  protected readonly draftSeverity = signal<FineSeverity | ''>('');
  protected readonly draftFrom = signal('');
  protected readonly draftTo = signal('');
  protected readonly draftSort = signal<string>(DEFAULT_SORT);

  /** Filtros da folha que estão valendo; o veículo travado da Gerência não conta. */
  protected readonly activeFilterCount = computed(() => {
    let n = 0;
    if (this.vehicleFilter() && !this.vehicleIdPrefilter()) n++;
    if (this.severityFilter()) n++;
    if (this.from() || this.to()) n++;
    if (this.sort() !== DEFAULT_SORT) n++;
    return n;
  });

  protected readonly deleting = signal<FineListItem | null>(null);
  protected readonly deletingBusy = signal(false);
  /** Failure of a row action (delete). Banner, right above the list. */
  protected readonly actionError = signal<string | null>(null);

  protected readonly totalPages = computed(() => {
    const t = this.total();
    const s = this.size();
    return t === 0 ? 1 : Math.ceil(t / s);
  });

  protected readonly pageNumber = computed(() => this.page() + 1);

  ngOnInit(): void {
    const prefilter = this.vehicleIdPrefilter();
    if (prefilter) {
      this.vehicleFilter.set(prefilter);
    }
    // Preload vehicles for denormalization + filter dropdown.
    this.vehiclesService.list({ size: 500, sort: 'plate_asc' }).subscribe({
      next: (res) => this.vehicles.set(res.content ?? []),
      error: () => this.vehicles.set([]),
    });
    this.reload(0);
  }

  protected setStatus(status: StatusChipValue): void {
    this.statusFilter.set(status);
    this.reload(0);
  }

  protected openFilters(): void {
    this.draftVehicle.set(this.vehicleFilter());
    this.draftSeverity.set(this.severityFilter());
    this.draftFrom.set(this.from());
    this.draftTo.set(this.to());
    this.draftSort.set(this.sort());
    this.filtersOpen.set(true);
  }

  /** "Limpar filtros" zera o rascunho; o veículo travado da Gerência fica. */
  protected clearDraft(): void {
    this.draftVehicle.set(this.vehicleIdPrefilter() ?? '');
    this.draftSeverity.set('');
    this.draftFrom.set('');
    this.draftTo.set('');
    this.draftSort.set(DEFAULT_SORT);
  }

  protected applyFilters(): void {
    this.vehicleFilter.set(this.vehicleIdPrefilter() ?? this.draftVehicle());
    this.severityFilter.set(this.draftSeverity());
    this.from.set(this.draftFrom());
    this.to.set(this.draftTo());
    this.sort.set(this.draftSort());
    this.reload(0);
  }

  protected onSummary(summary: FineSummary): void {
    this.pendingCount.set(summary.responsibilityPendingCount ?? 0);
  }

  protected driverNameOf(fine: FineListItem): string | null {
    const id = fineDriverId(fine);
    return id ? (this.driverNames().get(id) ?? null) : null;
  }

  /** A folha salvou: a linha sai de "A decidir" e a contagem desce. */
  protected onDecided(): void {
    this.pendingCount.update((n) => (n === null ? n : Math.max(0, n - 1)));
    this.reload(this.page());
  }

  private loadDriverNames(): void {
    if (this.driversRequested || !this.items().some((f) => f.responsibilityPending)) return;
    this.driversRequested = true;
    this.driverService.list({ size: 500, sort: 'name_asc' }).subscribe({
      next: (res) => this.driverNames.set(new Map((res.content ?? []).map((d) => [d.id, d.name]))),
      // Sem os nomes a pergunta diz "O motorista estava com o carro": não trava nada.
      error: () => (this.driversRequested = false),
    });
  }

  /** Chip "Achada na consulta automática" (V187). */
  protected isAuto(fine: FineListItem): boolean {
    return isAutoFine(fine);
  }

  protected prev(): void {
    if (this.page() > 0) this.reload(this.page() - 1);
  }

  protected next(): void {
    if (this.page() + 1 < this.totalPages()) this.reload(this.page() + 1);
  }

  /** "Buscar agora" trouxe resultado: a lista do carro relê a página em que está. */
  protected onLookupSearched(): void {
    this.reload(this.page());
  }

  private reload(page: number): void {
    this.finesService
      .list({
        vehicleId: this.vehicleFilter() || undefined,
        ...this.statusParams(),
        severity: this.severityFilter() || undefined,
        from: this.from() || undefined,
        to: this.to() || undefined,
        sort: this.sort(),
        page,
        size: this.pageSize(),
      })
      // `FinesService` already writes the failure into its `error` signal, which the
      // template renders as a banner — claim it so the safety net doesn't toast it too.
      .subscribe({
        next: () => this.loadDriverNames(),
        error: (err: unknown) => this.apiErrors.claim(err),
      });
  }

  /** "A decidir" vira `responsibilityPending=true`; os outros chips são o status. */
  private statusParams(): { status?: FineStatus; responsibilityPending?: true } {
    const value = this.statusFilter();
    if (value === RESPONSIBILITY_PENDING_CHIP) return { responsibilityPending: true };
    return value ? { status: value } : {};
  }

  protected statusInfo(status: FineStatus): { label: string; chip: string } {
    const o = FINE_STATUS_OPTIONS.find((x) => x.value === status);
    return o ? { label: o.label, chip: o.chip } : { label: status, chip: 'bg-surface-sunken dark:bg-surface-strong' };
  }

  protected severityInfo(sev: FineSeverity): { label: string; chip: string } {
    const o = FINE_SEVERITY_OPTIONS.find((x) => x.value === sev);
    return o ? { label: o.label, chip: o.chip } : { label: sev, chip: 'bg-surface-sunken dark:bg-surface-strong' };
  }

  protected vehicleLabel(vehicleId: string): string {
    const v = this.vehiclesById().get(vehicleId);
    if (!v) return '—';
    return `${this.formatPlate(v.plate)} · ${v.brand} ${v.model}`;
  }

  protected vehiclePlate(vehicleId: string): string {
    const v = this.vehiclesById().get(vehicleId);
    return v ? this.formatPlate(v.plate) : '—';
  }

  protected vehicleModel(vehicleId: string): string {
    const v = this.vehiclesById().get(vehicleId);
    return v ? formatVehicleLabel(v.brand, v.model) : '';
  }

  protected formatPlate(plate: string): string {
    return formatPlate(plate);
  }

  protected formatDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('pt-BR');
  }

  protected formatDateTime(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  protected formatCurrency(cents: number | null | undefined): string {
    if (cents == null) return '—';
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(cents / 100);
  }

  protected overdue(fine: FineListItem): boolean {
    if (fine.status !== 'PENDING' || !fine.dueDate) return false;
    const due = new Date(fine.dueDate + 'T00:00:00').getTime();
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return due < today;
  }

  protected openDetail(fine: FineListItem): void {
    this.router.navigate(['/multas', fine.id]);
  }

  protected askDelete(fine: FineListItem, event?: Event): void {
    event?.stopPropagation();
    this.deleting.set(fine);
  }

  protected cancelDelete(): void {
    if (this.deletingBusy()) return;
    this.deleting.set(null);
  }

  protected confirmDelete(): void {
    const f = this.deleting();
    if (!f) return;
    this.actionError.set(null);
    this.deletingBusy.set(true);
    this.finesService.remove(f.id).subscribe({
      next: () => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.notifications.success('Multa removida.');
        this.reload(this.page());
      },
      // Business failures (409 / 404) get the inline banner above the list — there is
      // no single field to anchor them to and the confirm dialog closes on error.
      error: (err: unknown) => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.actionError.set(this.apiErrors.messageFor(err, 'Não foi possível excluir a multa.'));
      },
    });
  }
}
