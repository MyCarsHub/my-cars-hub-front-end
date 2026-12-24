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
import { Observable, map } from 'rxjs';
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
import { ListTotals } from '../../components/lists/list-totals';
import { ApiErrorService } from '../../services/api-error.service';
import { DashboardService } from '../../services/dashboard.service';
import { ownedErrors } from '../../services/http-errors.context';
import { NotificationService } from '../../services/notification.service';
import { MaintenancesService } from '../../services/maintenances.service';
import { RecordWrites, type WriteWords } from '../../services/record-write';
import { UiNext } from '../../services/ui-next.service';
import { VehiclesService } from '../../services/vehicles.service';
import {
  ConcludeMaintenanceDialog,
  isInputRejection,
} from './components/conclude-maintenance-dialog/conclude-maintenance-dialog';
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
import {
  MAINTENANCE_TABS,
  type MaintenanceDay,
  type MaintenanceTab,
  type MaintenanceTotal,
  carMaintenanceKpis,
  carOf,
  maintenanceDaySources,
  maintenanceKpis,
  maintenanceTotalSources,
} from './maintenance-list-kpis';
import { maintenanceRowView } from './maintenance-row';
import { MAINTENANCE_WRITES, maintenanceName } from './maintenance-words';

const DEFAULT_SORT = 'service_date_desc';

/** Transições de status disponíveis numa linha (backend: `/conclude`, `/cancel`). */
type MaintenanceTransition = 'conclude' | 'cancel';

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
  private readonly notifications = inject(NotificationService);
  private readonly dashboard = inject(DashboardService);
  private readonly life = inject(DestroyRef);
  protected readonly ui = inject(UiNext);
  private readonly writes = new RecordWrites();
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

  protected readonly deleting = signal<MaintenanceListItem | null>(null);
  protected readonly deletingBusy = signal(false);
  /** Failure of a row action (delete / concluir / cancelar). Banner, right above the list. */
  protected readonly actionError = signal<string | null>(null);

  /** Transição de status pendente de confirmação (kebab → diálogo). */
  protected readonly pendingAction = signal<MaintenanceTransition | null>(null);
  protected readonly pendingItem = signal<MaintenanceListItem | null>(null);
  protected readonly actionBusy = signal(false);
  /**
   * Hodômetro do veículo da linha pendente. `VehicleListItem` não traz a leitura,
   * então ela é buscada ao abrir o diálogo e chega depois da abertura.
   */
  protected readonly pendingVehicleHodometer = signal<number | null>(null);
  /** A busca do hodômetro do veículo falhou: o campo abre vazio e sem sugestão. */
  protected readonly pendingVehicleFailed = signal(false);
  /**
   * Recusa da leitura pelo backend (400/422). Fica DENTRO do diálogo, que
   * permanece aberto com o valor digitado para o usuário corrigir e repetir.
   */
  protected readonly concludeError = signal<string | null>(null);

  protected readonly concludeOpen = computed(() => this.pendingAction() === 'conclude');
  protected readonly cancelOpen = computed(() => this.pendingAction() === 'cancel');

  /** Leitura sugerida: a real do veículo quando disponível, senão a já gravada. */
  protected readonly concludeDefault = computed(
    () => this.pendingVehicleHodometer() ?? this.pendingItem()?.hodometerReading ?? null,
  );

  protected readonly pendingLabel = computed(() => {
    const m = this.pendingItem();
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
  /** Visual novo: os números da empresa ou do carro. Só carregam com a chave ligada. */
  protected readonly totals = new ListTotals<MaintenanceTotal>();
  private readonly days = new ListTotals<MaintenanceDay, string>();
  protected readonly cards = computed(() =>
    (this.vehicleIdPrefilter() ? carMaintenanceKpis : maintenanceKpis)(
      (key) => this.totals.of(key),
      (key) => this.days.of(key),
      this.today,
    ),
  );
  private readonly otherFilters = computed(
    () => this.typeFilter() !== '' || (this.vehicleFilter() !== '' && !this.vehicleIdPrefilter()),
  );
  protected readonly filtered = computed(() => this.statusFilter() !== '' || this.otherFilters());
  protected readonly tabs = computed(() =>
    tabsWithCounts(MAINTENANCE_TABS, (key) => this.totals.of(key), !this.otherFilters()),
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
      if (!this.vehicleIdPrefilter()) this.vehicleFilter.set(url.text('veiculo'));
      this.typeFilter.set(url.oneOf('tipo', MAINTENANCE_TYPE_OPTIONS.map((o) => o.value), ''));
      this.sort.set(url.oneOf('ordem', MAINTENANCE_SORT_OPTIONS.map((o) => o.value), DEFAULT_SORT));
    },
    filters: () => ({
      status: this.statusFilter(),
      veiculo: this.vehicleIdPrefilter() ? '' : this.vehicleFilter(),
      tipo: this.typeFilter(),
      ordem: this.sort() === DEFAULT_SORT ? '' : this.sort(),
    }),
    loadTotals: () => this.loadTotals(),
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
    // No visual novo, com a foto, e sem trocar a lista da página Veículos.
    const cars = this.ui.on()
      ? everyCar(this.vehiclesService, true)
      : this.vehiclesService.list({ size: 500, sort: 'plate_asc' }).pipe(map((res) => res.content ?? []));
    cars.pipe(takeUntilDestroyed(this.life)).subscribe({
      next: (more) => this.vehicles.update((all) => [...all, ...more]),
      error: () => undefined,
    });
    this.list.start();
  }

  private loadTotals(): void {
    if (!this.ui.on()) return;
    const id = this.vehicleIdPrefilter();
    const car = id ? carOf(id, this.vehiclesService.getGerenciaSummary(id)) : undefined;
    this.totals.load(maintenanceTotalSources(this.maintenancesService, this.dashboard, car));
    this.days.load(maintenanceDaySources(this.maintenancesService, car));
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
    this.pendingItem.set(m);
    this.pendingVehicleHodometer.set(null);
    this.pendingVehicleFailed.set(false);
    this.concludeError.set(null);
    this.pendingAction.set('conclude');
    // O diálogo abre imediatamente com a leitura gravada e adota a do veículo
    // quando ela chega (enquanto o campo não foi editado).
    this.vehiclesService.getOne(m.vehicleId).subscribe({
      next: (v) => {
        if (this.pendingItem()?.id === m.id) this.pendingVehicleHodometer.set(v.hodometer ?? null);
      },
      // Sem a leitura do veículo o campo fica vazio: troca a dica genérica por
      // uma que diz explicitamente ao usuário para digitar a leitura atual.
      error: (err: unknown) => {
        this.apiErrors.claim(err);
        if (this.pendingItem()?.id === m.id) this.pendingVehicleFailed.set(true);
      },
    });
  }

  protected askCancel(m: MaintenanceListItem): void {
    this.pendingItem.set(m);
    this.pendingAction.set('cancel');
  }

  protected closeActionDialog(): void {
    if (this.actionBusy()) return;
    this.pendingAction.set(null);
    this.pendingItem.set(null);
    this.pendingVehicleHodometer.set(null);
    this.pendingVehicleFailed.set(false);
    this.concludeError.set(null);
  }

  protected confirmConclude(hodometerReading: number): void {
    const m = this.pendingItem();
    if (!m || this.actionBusy()) return;
    this.concludeError.set(null);
    this.runTransition(
      m,
      this.maintenancesService.conclude(m.id, { hodometerReading }, ownedErrors()),
      'Manutenção concluída.',
      MAINTENANCE_WRITES.conclude,
      // 400/422 = leitura recusada pelo backend; corrigível no próprio campo.
      (message) => this.concludeError.set(message),
    );
  }

  protected confirmCancel(): void {
    const m = this.pendingItem();
    if (!m || this.actionBusy()) return;
    this.runTransition(
      m,
      this.maintenancesService.cancel(m.id, ownedErrors()),
      'Manutenção cancelada.',
      MAINTENANCE_WRITES.cancel,
    );
  }

  /**
   * @param onFieldError Quando informado e o backend recusar a ENTRADA (400/422),
   * o diálogo permanece aberto com o valor digitado e a mensagem é renderizada
   * dentro dele. Os demais erros (409 de status, 404, 5xx) fecham e vão para o
   * banner — não há o que corrigir no campo.
   */
  private runTransition(
    item: MaintenanceListItem,
    request: Observable<unknown>,
    successMessage: string,
    words: WriteWords,
    onFieldError?: (message: string) => void,
  ): void {
    this.actionError.set(null);
    this.actionBusy.set(true);
    const done = (): void => {
      this.actionBusy.set(false);
      this.pendingAction.set(null);
      this.pendingItem.set(null);
      this.pendingVehicleHodometer.set(null);
      this.pendingVehicleFailed.set(false);
    };
    request.pipe(this.writes.answer(maintenanceName(item.description), words)).subscribe({
      next: () => {
        done();
        this.concludeError.set(null);
        this.notifications.success(successMessage);
        this.loadTotals();
        this.reload(this.page());
      },
      error: (err: unknown) => {
        const message = this.writes.failure(err, words);
        if (onFieldError && isInputRejection(err)) {
          this.actionBusy.set(false);
          onFieldError(message);
          return;
        }
        done();
        this.actionError.set(message);
      },
    });
  }

  protected askDelete(m: MaintenanceListItem): void {
    this.deleting.set(m);
  }

  protected cancelDelete(): void {
    if (this.deletingBusy()) return;
    this.deleting.set(null);
  }

  protected confirmDelete(): void {
    const m = this.deleting();
    if (!m || this.deletingBusy()) return;
    this.actionError.set(null);
    this.deletingBusy.set(true);
    const words = MAINTENANCE_WRITES.remove;
    const name = maintenanceName(m.description);
    this.maintenancesService.remove(m.id, ownedErrors()).pipe(this.writes.answer(name, words)).subscribe({
      next: () => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.notifications.success('Manutenção removida.');
        this.loadTotals();
        this.reload(this.page());
      },
      // Business failures (409 / 404) get the inline banner above the list — there is
      // no single field to anchor them to and the confirm dialog closes on error.
      error: (err: unknown) => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.actionError.set(this.writes.failure(err, words));
      },
    });
  }
}
