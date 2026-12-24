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
import { tabsWithCounts } from '../../components/lists/list-tabs';
import { ListSummary, ListToolbar } from '../../components/lists/list-toolbar/list-toolbar';
import { ListTotals } from '../../components/lists/list-totals';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { ownedErrors } from '../../services/http-errors.context';
import { RecordWrites } from '../../services/record-write';
import { UiNext } from '../../services/ui-next.service';
import {
  FilterChipGroup,
  FilterChipOption,
} from '../../components/filter-chip-group/filter-chip-group';
import { FilterButton, FilterSheet } from '../../components/core/filter-sheet/filter-sheet';
import { FineRecords } from './components/fine-records';
import {
  DUE_SOON_DAYS,
  FINE_TABS,
  type FineTab,
  type FineTotal,
  fineKpis,
  fineTotalSources,
  nextDueSource,
} from './fine-list-kpis';
import { fineName } from './fine-write';
import { FineTileKey, FinesKpis } from './fines-kpis';
import { FinesListRows } from './fines-list-rows';
import { fineRowView, todayIso } from './fine-row';
import { FineLookupCard } from './lookup/fine-lookup-card';
import { FineUnlistedCard } from './lookup/fine-unlisted-card';
import { FineResponsibilitySheet } from './responsibility/fine-responsibility-sheet';
import { fineDriverId } from './responsibility/fine-responsibility';
import { VehicleFineLookupCard } from './lookup/vehicle-fine-lookup-card';
import {
  FINE_SEVERITY_OPTIONS,
  FINE_SORT_OPTIONS,
  FineListItem,
  FineSeverity,
  FineStatus,
} from '../../types/fine.types';
import { VehicleListItem } from '../../types/vehicle.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';

/**
 * "A decidir" (FEAT-0658) não é um status da multa: filtra `responsibilityPending=true`.
 * Mora na mesma escolha de situação da folha Filtros e é o filtro do tile "A decidir".
 */
export const RESPONSIBILITY_PENDING_CHIP = 'RESPONSIBILITY_PENDING';
type StatusChipValue = FineStatus | '' | typeof RESPONSIBILITY_PENDING_CHIP;

/** Situação, na folha "Filtros" (canvas 15/12: sem fileira de chips em cima da lista). */
const STATUS_CHIPS: readonly FilterChipOption<StatusChipValue>[] = [
  { value: '', label: 'Todas' },
  { value: 'PENDING', label: 'Em aberto' },
  { value: RESPONSIBILITY_PENDING_CHIP, label: 'A decidir' },
  { value: 'PAID', label: 'Pagas' },
  { value: 'CONTESTED', label: 'Recorridas' },
  { value: 'CANCELED', label: 'Canceladas' },
];

const SEVERITY_CHIPS: readonly FilterChipOption<FineSeverity | ''>[] = FINE_SEVERITY_OPTIONS.map(
  (o) => ({ value: o.value, label: o.label }),
);

const DEFAULT_SORT = 'infraction_date_desc';
/** "Vencem em 7 dias": em aberto, o vencimento mais perto primeiro. */
const DUE_SORT = 'due_date_asc';
/** A busca do cabeçalho vai ao servidor depois de uma pausa na digitação. */
export const FINE_SEARCH_DEBOUNCE_MS = 300;
const DELETE_WORDS = {
  maybe: 'A multa pode ter sido excluída.',
  refused: 'Não foi possível excluir a multa.',
};
/** Os filtros que os cartões ligam e que não são uma aba, como ficam no endereço. */
const CARD_FILTERS = ['decidir', 'motorista', 'vencendo'] as const;

const isDay = (text: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(text);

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
    FineLookupCard,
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
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly life = inject(DestroyRef);
  private readonly kpis = viewChild(FinesKpis);
  protected readonly ui = inject(UiNext);
  private readonly writes = new RecordWrites();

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

  protected readonly vehicleFilter = signal<string>('');
  protected readonly statusFilter = signal<StatusChipValue>('');
  /** Nome do motorista na coluna Motorista e na pergunta "quem paga". */
  private readonly driverNames = signal<ReadonlyMap<string, string>>(new Map());
  private driversRequested = false;
  /** Multa com a folha "Quem assume" aberta. */
  protected readonly deciding = signal<FineListItem | null>(null);
  protected readonly severityFilter = signal<FineSeverity | ''>('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly sort = signal<string>(DEFAULT_SORT);
  protected readonly pageSize = signal(20);
  /** Busca do cabeçalho da Lista (no servidor, `q`): placa, modelo, motorista, infração ou auto. */
  protected readonly query = signal('');
  /** Os tiles cujo filtro não é a situação: `paidBy=DRIVER` e `dueWithinDays=7`. */
  private readonly tileFilter = signal<'driver' | 'dueSoon' | null>(null);
  private readonly today = computed(() => (this.ui.on() ? todayInBusinessTz() : todayIso()));

  /** O tile que está filtrando, lido do próprio filtro: nada a manter em dia. */
  protected readonly activeTile = computed<FineTileKey | null>(() => {
    const extra = this.tileFilter();
    if (extra) return extra;
    const status = this.statusFilter();
    if (status === RESPONSIBILITY_PENDING_CHIP) return 'decide';
    if (status !== 'PENDING') return null;
    // No visual novo o filtro dos 7 dias é só o dele: ordenar por vencimento não o liga.
    return this.sort() === DUE_SORT && !this.ui.on() ? 'dueSoon' : 'open';
  });

  /** Folha "Filtros": rascunho que só vale no Aplicar (como em Aluguéis). */
  protected readonly filtersOpen = signal(false);
  protected readonly draftStatus = signal<StatusChipValue>('');
  protected readonly draftVehicle = signal('');
  protected readonly draftSeverity = signal<FineSeverity | ''>('');
  protected readonly draftFrom = signal('');
  protected readonly draftTo = signal('');
  protected readonly draftSort = signal<string>(DEFAULT_SORT);

  /** Filtros da folha que estão valendo; o veículo travado da Gerência não conta. */
  protected readonly activeFilterCount = computed(() => {
    let n = 0;
    if (this.statusFilter()) n++;
    if (this.tileFilter() === 'driver') n++;
    if (this.vehicleFilter() && !this.vehicleIdPrefilter()) n++;
    if (this.severityFilter()) n++;
    if (this.from() || this.to()) n++;
    if (this.sort() !== DEFAULT_SORT) n++;
    return n;
  });

  /** As linhas prontas para a tela (a busca já veio filtrada do servidor). */
  protected readonly rows = computed(() => {
    const vehicles = this.vehiclesById();
    const names = this.driverNames();
    return this.items().map((fine) => {
      const driverId = fineDriverId(fine);
      return fineRowView(fine, vehicles.get(fine.vehicleId), driverId ? (names.get(driverId) ?? null) : null, this.today());
    });
  });

  /** Visual novo: a situação escolhida nas abas; `null` = quem filtra é um cartão que não é aba. */
  protected readonly tab = computed<FineTab | null>(() => {
    const status = this.statusFilter();
    return this.tileFilter() || status === RESPONSIBILITY_PENDING_CHIP ? null : status;
  });
  /** Visual novo: os números da empresa ou do carro. Só carregam com a chave ligada. */
  protected readonly totals = new ListTotals<FineTotal>();
  private readonly days = new ListTotals<'nextDue', string>();
  protected readonly cards = computed(() =>
    fineKpis(
      (key) => this.totals.of(key),
      this.activeTile(),
      this.days.of('nextDue'),
      !!this.vehicleIdPrefilter(),
    ),
  );
  /** Só o que está na folha e não aparece nas abas nem nos cartões. */
  protected readonly sheetFilterCount = computed(
    () =>
      [
        this.vehicleFilter() && !this.vehicleIdPrefilter(),
        this.severityFilter(),
        this.from() || this.to(),
        this.sort() !== DEFAULT_SORT && this.tileFilter() !== 'dueSoon',
      ].filter(Boolean).length,
  );
  protected readonly filtered = computed(
    () =>
      this.query().trim() !== '' ||
      this.statusFilter() !== '' ||
      this.tileFilter() !== null ||
      (this.vehicleFilter() !== '' && !this.vehicleIdPrefilter()) ||
      this.severityFilter() !== '' ||
      this.from() !== '' ||
      this.to() !== '',
  );
  protected readonly tabs = computed(() =>
    tabsWithCounts(
      FINE_TABS,
      (key) => this.totals.of(key),
      !this.query().trim() &&
        (!this.vehicleFilter() || !!this.vehicleIdPrefilter()) &&
        !this.severityFilter() &&
        !this.from() &&
        !this.to(),
    ),
  );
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
    // A busca pode ser o nome de um motorista: fica fora do endereço.
    readFilters: (url) => {
      const card = url.oneOf('cartao', CARD_FILTERS, '' as (typeof CARD_FILTERS)[number]);
      const status = url.oneOf('status', FINE_TABS.map((t) => t.value), '');
      this.statusFilter.set(
        card === 'decidir' ? RESPONSIBILITY_PENDING_CHIP : card === 'vencendo' ? 'PENDING' : card ? '' : status,
      );
      this.tileFilter.set(card === 'motorista' ? 'driver' : card === 'vencendo' ? 'dueSoon' : null);
      if (!this.vehicleIdPrefilter()) this.vehicleFilter.set(url.text('veiculo'));
      this.severityFilter.set(url.oneOf('gravidade', FINE_SEVERITY_OPTIONS.map((o) => o.value), ''));
      if (isDay(url.text('de'))) this.from.set(url.text('de'));
      if (isDay(url.text('ate'))) this.to.set(url.text('ate'));
      this.sort.set(url.oneOf('ordem', FINE_SORT_OPTIONS.map((o) => o.value), DEFAULT_SORT));
    },
    filters: () => {
      const tile = this.tileFilter();
      const deciding = this.statusFilter() === RESPONSIBILITY_PENDING_CHIP;
      return {
        status: this.tab() ?? '',
        cartao: deciding ? 'decidir' : tile === 'driver' ? 'motorista' : tile ? 'vencendo' : '',
        veiculo: this.vehicleIdPrefilter() ? '' : this.vehicleFilter(),
        gravidade: this.severityFilter(),
        de: this.from(),
        ate: this.to(),
        ordem: this.sort() === DEFAULT_SORT ? '' : this.sort(),
      };
    },
    loadTotals: () => this.loadTotals(),
    answered: () => this.loadDriverNames(),
    request: (page) =>
      this.finesService.list({
        vehicleId: this.vehicleFilter() || undefined,
        ...this.statusParams(),
        paidBy: this.tileFilter() === 'driver' ? 'DRIVER' : undefined,
        dueWithinDays: this.tileFilter() === 'dueSoon' ? DUE_SOON_DAYS : undefined,
        q: this.query().trim() || undefined,
        severity: this.severityFilter() || undefined,
        from: this.from() || undefined,
        to: this.to() || undefined,
        sort: this.sort(),
        page,
        size: this.pageSize(),
      }),
    // `FinesService` already writes the failure into its `error` signal, which the
    // template renders as a banner — claim it so the safety net doesn't toast it too.
    failed: (err) => this.apiErrors.claim(err),
  });

  constructor() {
    // A busca relê a lista da página 1 quando a digitação pausa; o valor inicial não conta. No
    // visual novo quem espera a pausa é o campo da barra.
    toObservable(this.query)
      .pipe(filter(() => !this.ui.on()), skip(1), debounceTime(FINE_SEARCH_DEBOUNCE_MS), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => this.reload(0));
  }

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
    const car = this.vehicleIdPrefilter();
    this.totals.load(
      fineTotalSources(
        this.finesService,
        car ? { id: car, summary: this.vehiclesService.getGerenciaSummary(car) } : undefined,
      ),
    );
    this.days.load({ nextDue: nextDueSource(this.finesService, car) });
  }

  protected onSearch(text: string): void {
    this.query.set(text);
    this.reload(0);
  }

  protected onTab(tab: FineTab): void {
    if (this.tileFilter() === 'dueSoon') this.sort.set(DEFAULT_SORT);
    this.tileFilter.set(null);
    this.statusFilter.set(tab);
    this.reload(0);
  }

  protected onCard(key: string): void {
    this.selectTile(key as FineTileKey);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.statusFilter.set('');
    this.tileFilter.set(null);
    this.vehicleFilter.set(this.vehicleIdPrefilter() ?? '');
    this.severityFilter.set('');
    this.from.set('');
    this.to.set('');
    this.sort.set(DEFAULT_SORT);
    this.reload(0);
  }

  protected retry(): void {
    this.list.retry();
  }

  /** Os números do topo, de qual visual for: um só está na tela. */
  private reloadNumbers(): void {
    this.kpis()?.reload();
    this.loadTotals();
  }

  /** Tile tocado: filtra por ele; tocar o que já filtra volta para todas. */
  protected selectTile(tile: FineTileKey): void {
    if (this.activeTile() === tile) {
      this.statusFilter.set('');
      this.tileFilter.set(null);
      if (tile === 'dueSoon') this.sort.set(DEFAULT_SORT);
    } else {
      const status: StatusChipValue =
        tile === 'decide' ? RESPONSIBILITY_PENDING_CHIP : tile === 'driver' ? '' : 'PENDING';
      this.statusFilter.set(status);
      this.tileFilter.set(tile === 'driver' || tile === 'dueSoon' ? tile : null);
      this.sort.set(tile === 'dueSoon' ? DUE_SORT : this.sort() === DUE_SORT ? DEFAULT_SORT : this.sort());
    }
    this.reload(0);
  }

  protected onQuery(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected openFilters(): void {
    this.draftStatus.set(this.statusFilter());
    this.draftVehicle.set(this.vehicleFilter());
    this.draftSeverity.set(this.severityFilter());
    this.draftFrom.set(this.from());
    this.draftTo.set(this.to());
    this.draftSort.set(this.sort());
    this.filtersOpen.set(true);
  }

  /** "Limpar filtros" zera o rascunho; o veículo travado da Gerência fica. */
  protected clearDraft(): void {
    this.draftStatus.set('');
    this.draftVehicle.set(this.vehicleIdPrefilter() ?? '');
    this.draftSeverity.set('');
    this.draftFrom.set('');
    this.draftTo.set('');
    this.draftSort.set(DEFAULT_SORT);
  }

  protected applyFilters(): void {
    // Mudou a situação na folha: o filtro do tile ("Com o motorista", "Vencem em 7 dias") sai.
    if (this.draftStatus() !== this.statusFilter()) this.tileFilter.set(null);
    this.statusFilter.set(this.draftStatus());
    this.vehicleFilter.set(this.vehicleIdPrefilter() ?? this.draftVehicle());
    this.severityFilter.set(this.draftSeverity());
    this.from.set(this.draftFrom());
    this.to.set(this.draftTo());
    this.sort.set(this.draftSort());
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
    this.list.reload(page);
  }

  /** "A decidir" vira `responsibilityPending=true`; os outros valores são o status. */
  private statusParams(): { status?: FineStatus; responsibilityPending?: true } {
    const value = this.statusFilter();
    if (value === RESPONSIBILITY_PENDING_CHIP) return { responsibilityPending: true };
    return value ? { status: value } : {};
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
    this.deleting.set(fine);
  }

  protected cancelDelete(): void {
    if (this.deletingBusy()) return;
    this.deleting.set(null);
  }

  protected confirmDelete(): void {
    const f = this.deleting();
    if (!f || this.deletingBusy()) return;
    this.actionError.set(null);
    this.deletingBusy.set(true);
    this.finesService.remove(f.id, ownedErrors()).pipe(this.writes.answer(fineName(f), DELETE_WORDS)).subscribe({
      next: () => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.notifications.success('Multa removida.');
        this.reloadNumbers();
        this.reload(this.page());
      },
      // Business failures (409 / 404) get the inline banner above the list — there is
      // no single field to anchor them to and the confirm dialog closes on error.
      error: (err: unknown) => {
        this.deletingBusy.set(false);
        this.deleting.set(null);
        this.actionError.set(this.writes.failure(err, DELETE_WORDS));
      },
    });
  }
}
