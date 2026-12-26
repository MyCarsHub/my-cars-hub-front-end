import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DockCreate } from '../../components/core/dock/dock.store';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { everyCar } from '../../components/lists/every-car';
import { ListCreate } from '../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../components/lists/list-kpis/list-kpis';
import { ListLoad } from '../../components/lists/list-load';
import { tabsWithCounts } from '../../components/lists/list-tabs';
import { ListFilterSelect, ListSummary, ListToolbar } from '../../components/lists/list-toolbar/list-toolbar';
import { AccessService } from '../../services/access.service';
import { ApiErrorService } from '../../services/api-error.service';
import { MaintenancesService } from '../../services/maintenances.service';
import { UiNext } from '../../services/ui-next.service';
import { VehiclesService } from '../../services/vehicles.service';
import { ConcludeMaintenanceDialog } from './components/conclude-maintenance-dialog/conclude-maintenance-dialog';
import { MaintenanceRecords } from './components/maintenance-records';
import { MaintenancesListRows } from './components/maintenances-list-rows';
import {
  MAINTENANCE_SORT_OPTIONS,
  MAINTENANCE_STATUS_OPTIONS,
  MAINTENANCE_TYPE_OPTIONS,
  MaintenanceListItem,
  MaintenanceStatus,
  MaintenanceType,
} from '../../types/maintenance.types';
import { VehicleListItem } from '../../types/vehicle.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';
import { MaintenanceListActions } from './maintenance-list-actions';
import { MAINTENANCE_TABS, type MaintenanceTab } from './maintenance-list-kpis';
import { MaintenanceListNumbers } from './maintenance-list-numbers';
import { maintenanceRowView } from './maintenance-row';

const DEFAULT_SORT = 'service_date_desc';

@Component({
  selector: 'app-maintenances-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    VehicleLabelPipe,
    FormsModule,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    ConcludeMaintenanceDialog,
    AlertBanner,
    DockCreate,
    ListCreate,
    ListFilterSelect,
    ListKpiCards,
    ListSummary,
    ListToolbar,
    MaintenanceRecords,
    MaintenancesListRows,
  ],
  templateUrl: './maintenances-list.html',
})
export class MaintenancesList implements OnInit {
  private readonly maintenancesService = inject(MaintenancesService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly life = inject(DestroyRef);
  protected readonly ui = inject(UiNext);
  protected readonly access = inject(AccessService);
  private readonly today = todayInBusinessTz();

  /**
   * When provided, the list is locked to a single vehicle: the vehicle dropdown is hidden.
   * Used by the vehicle Gerência drill-down pages.
   */
  readonly vehicleIdPrefilter = input<string | undefined>(undefined);

  protected readonly typeOptions = MAINTENANCE_TYPE_OPTIONS;
  protected readonly statusOptions = MAINTENANCE_STATUS_OPTIONS;
  protected readonly sortOptions = MAINTENANCE_SORT_OPTIONS;

  protected readonly items = this.maintenancesService.items;
  protected readonly loading = this.maintenancesService.loading;
  protected readonly error = this.maintenancesService.error;
  protected readonly page = this.maintenancesService.page;
  protected readonly size = this.maintenancesService.size;
  protected readonly total = this.maintenancesService.total;

  protected readonly vehicles = signal<VehicleListItem[]>([]);
  protected readonly vehiclesById = computed(() => {
    const map = new Map<string, VehicleListItem>();
    for (const v of this.vehicles()) map.set(v.id, v);
    return map;
  });

  protected readonly vehicleFilter = signal<string>('');
  protected readonly typeFilter = signal<MaintenanceType | ''>('');
  protected readonly statusFilter = signal<MaintenanceStatus | ''>('');
  protected readonly sort = signal<string>(DEFAULT_SORT);
  protected readonly pageSize = signal(20);

  protected readonly actions = new MaintenanceListActions((spent) => {
    this.numbers.load(spent);
    this.reload(this.page());
  });
  protected readonly deleting = this.actions.removal.record;
  protected readonly concludeOpen = computed(() => this.actions.conclusion.record() !== null);
  protected readonly cancelOpen = computed(() => this.actions.cancelation.record() !== null);

  protected readonly concludeLabel = computed(() => {
    const m = this.actions.conclusion.record();
    if (!m) return '';
    return `${this.vehiclePlate(m.vehicleId)}${this.ui.on() ? ', ' : ' · '}${m.description}`;
  });

  protected readonly totalPages = computed(() => {
    const t = this.total();
    const s = this.size();
    return t === 0 ? 1 : Math.ceil(t / s);
  });

  protected readonly pageNumber = computed(() => this.page() + 1);

  protected readonly noun = ['manutenção', 'manutenções'] as const;
  protected readonly rows = computed(() => {
    const cars = this.vehiclesById();
    return this.items().map((m) => maintenanceRowView(m, cars.get(m.vehicleId), this.today));
  });
  protected readonly numbers = new MaintenanceListNumbers(() => this.vehicleFilter(), this.today);
  protected readonly filtered = computed(
    () =>
      this.statusFilter() !== '' ||
      this.typeFilter() !== '' ||
      (this.vehicleFilter() !== '' && !this.vehicleIdPrefilter()),
  );
  /** O carro não esconde as contagens: elas já são dele. */
  protected readonly tabs = computed(() =>
    tabsWithCounts(MAINTENANCE_TABS, (tab) => this.numbers.count(tab), this.typeFilter() === ''),
  );
  /** "TST-0A10, Chevrolet Onix", na lista de um carro só. */
  protected readonly carLine = computed(() => {
    const car = this.vehiclesById().get(this.vehicleIdPrefilter() ?? '');
    if (!car) return '';
    return [formatPlate(car.plate), formatVehicleLabel(car.brand, car.model)].filter(Boolean).join(', ');
  });

  private readonly list = new ListLoad({
    page: this.page,
    readFilters: (url) => {
      this.statusFilter.set(url.oneOf('status', MAINTENANCE_TABS.map((t) => t.value), ''));
      if (!this.vehicleIdPrefilter()) this.vehicleFilter.set(url.id('veiculo'));
      this.typeFilter.set(url.oneOf('tipo', MAINTENANCE_TYPE_OPTIONS.map((o) => o.value), ''));
      this.sort.set(url.oneOf('ordem', MAINTENANCE_SORT_OPTIONS.map((o) => o.value), DEFAULT_SORT));
    },
    filters: () => ({
      status: this.statusFilter(),
      veiculo: this.vehicleIdPrefilter() ? '' : this.vehicleFilter(),
      tipo: this.typeFilter(),
      ordem: this.sort() === DEFAULT_SORT ? '' : this.sort(),
    }),
    loadTotals: () => this.numbers.load(),
    request: (page) =>
      this.maintenancesService.list({
        vehicleId: this.vehicleFilter() || undefined,
        type: this.typeFilter() || undefined,
        status: this.statusFilter() || undefined,
        sort: this.sort(),
        page,
        size: this.pageSize(),
      }),
    // `MaintenancesService` already writes the failure into its `error` signal, which
    // the template renders as a banner — claim it so the safety net doesn't toast it.
    failed: (err) => this.apiErrors.claim(err),
  });

  ngOnInit(): void {
    const prefilter = this.vehicleIdPrefilter();
    if (prefilter) {
      this.vehicleFilter.set(prefilter);
    }
    if (this.access.canSee('VEHICLES')) {
      // No visual novo, com a foto, e sem trocar a lista da página Veículos.
      everyCar(this.vehiclesService, this.ui.on()).pipe(takeUntilDestroyed(this.life)).subscribe({
        next: (more) => this.vehicles.update((all) => [...all, ...more]),
        error: () => undefined,
      });
    }
    this.list.start();
  }

  protected onTab(tab: MaintenanceTab): void {
    this.statusFilter.set(tab);
    this.reload(0);
  }

  protected retry(): void {
    this.list.retry();
  }

  protected onFilterChange(): void {
    this.reload(0);
  }

  protected clearFilters(): void {
    this.vehicleFilter.set(this.vehicleIdPrefilter() ?? '');
    this.typeFilter.set('');
    this.statusFilter.set('');
    this.sort.set(DEFAULT_SORT);
    this.reload(0);
  }

  protected prev(): void {
    if (this.page() > 0) this.reload(this.page() - 1);
  }

  protected next(): void {
    if (this.page() + 1 < this.totalPages()) this.reload(this.page() + 1);
  }

  protected reload(page: number): void {
    this.numbers.follow();
    this.list.reload(page);
  }

  protected vehiclePlate(vehicleId: string): string {
    const v = this.vehiclesById().get(vehicleId);
    return v ? this.formatPlate(v.plate) : '—';
  }

  protected formatPlate(plate: string): string {
    return formatPlate(plate);
  }

  /**
   * Sem `$event`: o próprio {@link ActionsMenu} já barra a propagação para a
   * linha (host `(click)`). Chamar `stopPropagation()` aqui impedia o clique de
   * chegar ao painel do menu, que então NÃO fechava e ficava por cima do
   * diálogo (painel `z-[60]` × diálogo `z-50`).
   */
  protected askConclude(m: MaintenanceListItem): void {
    this.actions.askConclude(m);
  }

  protected confirmConclude(hodometerReading: number): void {
    this.actions.conclusion.confirm(hodometerReading);
  }

  protected askCancel(m: MaintenanceListItem): void {
    this.actions.cancelation.ask(m);
  }

  protected confirmCancel(): void {
    this.actions.cancelation.confirm();
  }

  protected askDelete(m: MaintenanceListItem): void {
    this.actions.removal.ask(m);
  }

  protected confirmDelete(): void {
    this.actions.removal.confirm();
  }
}
