import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { debounceTime, distinctUntilChanged, filter, map, skip } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { DockCreate } from '../../components/core/dock/dock.store';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { ConfirmDialog } from '../../components/core/confirm-dialog/confirm-dialog';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { everyCar } from '../../components/lists/every-car';
import { EVERY_PAGE_SIZE, everyPage } from '../../components/lists/every-page';
import { ListCreate } from '../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../components/lists/list-kpis/list-kpis';
import { ListLoad } from '../../components/lists/list-load';
import { ListSummary, ListToolbar } from '../../components/lists/list-toolbar/list-toolbar';
import { RowAction } from '../../components/lists/row-action';
import { ApiErrorService } from '../../services/api-error.service';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { ownedErrors } from '../../services/http-errors.context';
import { UiNext } from '../../services/ui-next.service';
import {
  FilterChipGroup,
  FilterChipOption,
} from '../../components/filter-chip-group/filter-chip-group';
import { FilterButton, FilterSheet } from '../../components/core/filter-sheet/filter-sheet';
import { FineRecords } from './components/fine-records';
import type { FineTab } from './fine-list-kpis';
import { FineListFilters, STATUS_CHIPS } from './fine-list-filters';
import { FineListNumbers } from './fine-list-numbers';
import { fineName } from './fine-write';
import { FineTileKey, FinesKpis } from './fines-kpis';
import { FinesListRows } from './fines-list-rows';
import { fineRowView, todayIso } from './fine-row';
import { FineLookupBlock } from './lookup/fine-lookup-block';
import { FineLookupCard } from './lookup/fine-lookup-card';
import { FineLookupInvite } from './lookup/fine-lookup-invite';
import { FineUnlistedCard } from './lookup/fine-unlisted-card';
import { FineResponsibilitySheet } from './responsibility/fine-responsibility-sheet';
import { fineDriverId } from './responsibility/fine-responsibility';
import { VehicleFineLookupCard } from './lookup/vehicle-fine-lookup-card';
import {
  FINE_SEVERITY_OPTIONS,
  FINE_SORT_OPTIONS,
  FineListItem,
  FineSeverity,
} from '../../types/fine.types';
import { VehicleListItem } from '../../types/vehicle.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';

const SEVERITY_CHIPS: readonly FilterChipOption<FineSeverity | ''>[] = FINE_SEVERITY_OPTIONS.map(
  (o) => ({ value: o.value, label: o.label }),
);

/** A busca do cabeçalho vai ao servidor depois de uma pausa na digitação. */
export const FINE_SEARCH_DEBOUNCE_MS = 300;
const DELETE_WORDS = {
  maybe: 'A multa pode ter sido excluída.',
  refused: 'Não foi possível excluir a multa.',
};

@Component({
  selector: 'app-fines-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    VehicleLabelPipe,
    FormsModule,
    RouterLink,
    DefaultPageLayout,
    ConfirmDialog,
    AlertBanner,
    FilterChipGroup,
    FilterButton,
    FilterSheet,
    FinesKpis,
    FinesListRows,
    FineLookupBlock,
    FineLookupCard,
    FineLookupInvite,
    FineUnlistedCard,
    VehicleFineLookupCard,
    FineResponsibilitySheet,
    DockCreate,
    FineRecords,
    ListCreate,
    ListKpiCards,
    ListSummary,
    ListToolbar,
  ],
  templateUrl: './fines-list.html',
})
export class FinesList implements OnInit {
  private readonly finesService = inject(FinesService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly driverService = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly router = inject(Router);
  private readonly life = inject(DestroyRef);
  private readonly kpis = viewChild(FinesKpis);
  protected readonly lookup = viewChild(FineLookupBlock);
  /** A busca automática abre a página e tem a ação laranja; antes de o bloco existir, também. */
  protected readonly lookupLeads = computed(
    () => !this.vehicleIdPrefilter() && (this.lookup()?.leads() ?? true),
  );
  protected readonly ui = inject(UiNext);

  /**
   * When provided, the list is locked to a single vehicle: the vehicle filter dropdown
   * is hidden, filters are prefilled and the fleet-wide "Todos" option is disabled.
   * Used by the vehicle Gerência drill-down pages.
   */
  readonly vehicleIdPrefilter = input<string | undefined>(undefined);

  protected readonly statusChips = STATUS_CHIPS;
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

  protected readonly filters = new FineListFilters(this.ui.on, () => this.vehicleIdPrefilter());
  /** Nome do motorista na coluna Motorista e na pergunta "quem paga". */
  private readonly driverNames = signal<ReadonlyMap<string, string>>(new Map());
  private driversRequested = false;
  /** Multa com a folha "Quem assume" aberta. */
  protected readonly deciding = signal<FineListItem | null>(null);
  protected readonly pageSize = signal(20);
  private readonly today = computed(() => (this.ui.on() ? todayInBusinessTz() : todayIso()));

  /** Folha "Filtros": o rascunho dela mora em `filters.draft`. */
  protected readonly filtersOpen = signal(false);

  /** As linhas prontas para a tela (a busca já veio filtrada do servidor). */
  protected readonly rows = computed(() => {
    const vehicles = this.vehiclesById();
    const names = this.driverNames();
    return this.items().map((fine) => {
      const driverId = fineDriverId(fine);
      return fineRowView(fine, vehicles.get(fine.vehicleId), driverId ? (names.get(driverId) ?? null) : null, this.today());
    });
  });

  protected readonly numbers = new FineListNumbers(this.filters);
  protected readonly noun = ['multa', 'multas'] as const;
  protected readonly heading = computed(() => (this.vehicleIdPrefilter() ? 'Lista de multas' : 'Multas'));
  /** "TST-0A10, Chevrolet Onix", na lista de um carro só. */
  protected readonly carLine = computed(() => {
    const car = this.vehiclesById().get(this.vehicleIdPrefilter() ?? '');
    if (!car) return '';
    return [formatPlate(car.plate), formatVehicleLabel(car.brand, car.model)].filter(Boolean).join(', ');
  });

  private readonly list = new ListLoad({
    page: this.page,
    readFilters: (url) => this.filters.read(url),
    filters: () => this.filters.address(),
    loadTotals: () => this.numbers.load(),
    answered: () => this.loadDriverNames(),
    request: (page) =>
      this.finesService.list({ ...this.filters.request(), page, size: this.pageSize() }),
    // `FinesService` already writes the failure into its `error` signal, which the
    // template renders as a banner — claim it so the safety net doesn't toast it too.
    failed: (err) => this.apiErrors.claim(err),
  });

  constructor() {
    // A busca relê a lista da página 1 quando a digitação pausa; o valor inicial não conta. No
    // visual novo quem espera a pausa é o campo da barra.
    toObservable(this.filters.query)
      .pipe(filter(() => !this.ui.on()), skip(1), debounceTime(FINE_SEARCH_DEBOUNCE_MS), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.reload(0));
  }

  /** Failure of a row action (delete). Banner, right above the list. */
  protected readonly actionError = signal<string | null>(null);
  private readonly removal = new RowAction<FineListItem>({
    request: (fine) => this.finesService.remove(fine.id, ownedErrors()),
    name: fineName,
    words: DELETE_WORDS,
    success: 'Multa removida.',
    error: this.actionError,
    done: () => {
      this.reloadNumbers();
      this.reload(this.page());
    },
  });
  protected readonly deleting = this.removal.record;
  protected readonly deletingBusy = this.removal.busy;

  protected readonly totalPages = computed(() => {
    const t = this.total();
    const s = this.size();
    return t === 0 ? 1 : Math.ceil(t / s);
  });

  protected readonly pageNumber = computed(() => this.page() + 1);

  ngOnInit(): void {
    const prefilter = this.vehicleIdPrefilter();
    if (prefilter) {
      this.filters.vehicle.set(prefilter);
    }
    // Preload vehicles for denormalization + filter dropdown.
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

  protected onSearch(text: string): void {
    this.filters.query.set(text);
    this.reload(0);
  }

  protected onTab(tab: FineTab): void {
    this.filters.onTab(tab);
    this.reload(0);
  }

  protected onCard(key: string): void {
    this.selectTile(key as FineTileKey);
  }

  protected clearFilters(): void {
    this.filters.clear();
    this.reload(0);
  }

  protected retry(): void {
    this.list.retry();
  }

  /** Os números do topo, de qual visual for: um só está na tela. */
  private reloadNumbers(): void {
    this.kpis()?.reload();
    this.numbers.load();
  }

  protected selectTile(tile: FineTileKey): void {
    this.filters.selectTile(tile);
    this.reload(0);
  }

  protected onQuery(event: Event): void {
    this.filters.query.set((event.target as HTMLInputElement).value);
  }

  protected openFilters(): void {
    this.filters.draft.copy(this.filters);
    this.filtersOpen.set(true);
  }

  /** "Limpar filtros" zera o rascunho; o veículo travado da Gerência fica. */
  protected clearDraft(): void {
    this.filters.draft.reset(this.vehicleIdPrefilter());
  }

  protected applyFilters(): void {
    this.filters.applyDraft();
    this.reload(0);
  }

  protected driverNameOf(fine: FineListItem): string | null {
    const id = fineDriverId(fine);
    return id ? (this.driverNames().get(id) ?? null) : null;
  }

  /** A folha salvou: a linha sai de "A decidir" e os números do topo são relidos. */
  protected onDecided(): void {
    this.reloadNumbers();
    this.reload(this.page());
  }

  private loadDriverNames(): void {
    if (this.driversRequested || !this.items().some((f) => fineDriverId(f))) return;
    this.driversRequested = true;
    const drivers = this.ui.on()
      ? everyPage((page) => this.driverService.list({ page, size: EVERY_PAGE_SIZE, sort: 'name_asc' }, { apart: true }))
      : this.driverService.list({ size: 500, sort: 'name_asc' }).pipe(map((res) => res.content ?? []));
    drivers.pipe(takeUntilDestroyed(this.life)).subscribe({
      next: (more) => this.driverNames.update((all) => new Map([...all, ...more.map((d) => [d.id, d.name] as const)])),
      // Sem os nomes a coluna mostra "—": não trava nada.
      error: () => (this.driversRequested = false),
    });
  }

  protected prev(): void {
    if (this.page() > 0) this.reload(this.page() - 1);
  }

  protected next(): void {
    if (this.page() + 1 < this.totalPages()) this.reload(this.page() + 1);
  }

  /** "Buscar agora" trouxe resultado: a lista e os números relêem. */
  protected onLookupSearched(): void {
    this.reloadNumbers();
    this.reload(this.page());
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

  protected openDetail(fine: FineListItem): void {
    this.router.navigate(['/multas', fine.id]);
  }

  protected askDelete(fine: FineListItem): void {
    this.removal.ask(fine);
  }

  protected cancelDelete(): void {
    this.removal.cancel();
  }

  protected confirmDelete(): void {
    this.removal.confirm();
  }
}
