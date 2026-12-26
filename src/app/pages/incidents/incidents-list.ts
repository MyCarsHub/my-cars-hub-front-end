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
import { ListTotals } from '../../components/lists/list-totals';
import { RowAction } from '../../components/lists/row-action';
import { ApiErrorService } from '../../services/api-error.service';
import { ownedErrors } from '../../services/http-errors.context';
import { UiNext } from '../../services/ui-next.service';
import { VehicleIncidentsService } from '../../services/vehicle-incidents.service';
import { VehiclesService } from '../../services/vehicles.service';
import { VehicleListItem } from '../../types/vehicle.types';
import {
  INCIDENT_INSURANCE_FILTER_OPTIONS,
  INCIDENT_RESOLUTION_FILTER_OPTIONS,
  INCIDENT_SORT_OPTIONS,
  INCIDENT_TYPE_FILTER_OPTIONS,
  INSURANCE_DIMENSION_LABEL,
  IncidentInsuranceStatus,
  IncidentResolutionStatus,
  IncidentType,
  VehicleIncidentListItem,
} from '../../types/vehicle-incident.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { formatPlate } from '../../utils/display-format';
import { VehicleLabelPipe } from '../../pipes/vehicle-label.pipe';
import { VehicleFilterChip } from '../../components/lists/vehicle-filter-chip/vehicle-filter-chip';
import {
  VEHICLE_QUERY_PARAM,
  VehicleQueryFilter,
} from '../../components/lists/vehicle-filter-chip/vehicle-query-filter';
import { IncidentRecords } from './components/incident-records';
import { IncidentsListRows } from './components/incidents-list-rows';
import {
  INCIDENT_TABS,
  type IncidentTab,
  type IncidentTotal,
  incidentCountKpis,
  incidentKpis,
  incidentTotalSources,
} from './incident-list-kpis';
import { incidentRights } from './incident-rights';
import { incidentRowView } from './incident-row';
import { INCIDENT_WRITES, incidentName } from './incident-words';

const DEFAULT_SORT = 'occurred_desc';
const isDay = (text: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(text);

/**
 * Visão consolidada de sinistros cross-veículos: a lista filtrável É a tela.
 *
 * No visual de hoje não há resumo (decisão do dono) nem a chamada a
 * `GET /vehicle-incidents/summary`. No visual novo os quatro cartões voltaram, no desenho que ele
 * aprovou, e só ali o resumo é pedido.
 *
 * DADO PESSOAL: a linha da listagem NÃO traz os dados do terceiro envolvido
 * (nome, documento, telefone, placa). O backend os mantém fora do
 * `VehicleIncidentListItemDto` de propósito e esta tela não pode reintroduzi-los
 * — nem buscando o detalhe por baixo para "enriquecer" a lista.
 */
@Component({
  selector: 'app-incidents-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    VehicleLabelPipe,
    FormsModule,
    RouterLink,
    DefaultPageLayout,
    PageCard,
    ConfirmDialog,
    AlertBanner,
    VehicleFilterChip,
    DockCreate,
    IncidentRecords,
    IncidentsListRows,
    ListCreate,
    ListFilterSelect,
    ListKpiCards,
    ListSummary,
    ListToolbar,
  ],
  providers: [VehicleQueryFilter],
  templateUrl: './incidents-list.html',
})
export class IncidentsList implements OnInit {
  private readonly incidentsService = inject(VehicleIncidentsService);
  private readonly vehiclesService = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly life = inject(DestroyRef);
  protected readonly ui = inject(UiNext);
  private readonly today = todayInBusinessTz();

  /** Trava a lista num veículo só (drill-down a partir do detalhe do veículo). */
  readonly vehicleIdPrefilter = input<string | undefined>(undefined);

  /**
   * `?vehicleId=` — the vehicle detail links here narrowed to one car (FEAT-0698). The URL
   * follows the vehicle select too, so Back and a shared link restore the same list.
   */
  protected readonly vehicleQuery = inject(VehicleQueryFilter);

  /** One marker per car: the chip only when the vehicle select cannot show it (not in the list). */
  protected readonly showVehicleChip = computed(() => {
    const id = this.vehicleQuery.id();
    return !this.vehicleIdPrefilter() && id !== '' && !this.vehiclesById().has(id);
  });

  protected readonly typeOptions = INCIDENT_TYPE_FILTER_OPTIONS;
  protected readonly resolutionOptions = INCIDENT_RESOLUTION_FILTER_OPTIONS;
  protected readonly insuranceOptions = INCIDENT_INSURANCE_FILTER_OPTIONS;
  protected readonly can = incidentRights();
  /** Who does not see Gastos has no order by cost: it would tell which incident cost more. */
  protected readonly sortOptions = computed(() =>
    INCIDENT_SORT_OPTIONS.filter((o) => this.can.seesValues() || !o.value.includes('cost')),
  );

  protected readonly insuranceDimensionLabel = INSURANCE_DIMENSION_LABEL;

  protected readonly items = this.incidentsService.items;
  protected readonly loading = this.incidentsService.loading;
  protected readonly error = this.incidentsService.error;
  protected readonly page = this.incidentsService.page;
  protected readonly size = this.incidentsService.size;
  protected readonly total = this.incidentsService.total;

  protected readonly vehicles = signal<VehicleListItem[]>([]);
  protected readonly vehiclesById = computed(() => {
    const map = new Map<string, VehicleListItem>();
    for (const v of this.vehicles()) map.set(v.id, v);
    return map;
  });

  protected readonly vehicleFilter = signal<string>('');
  protected readonly typeFilter = signal<IncidentType | ''>('');
  protected readonly resolutionFilter = signal<IncidentResolutionStatus | 'ACTIVE' | ''>('');
  protected readonly insuranceFilter = signal<IncidentInsuranceStatus | ''>('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly sort = signal<string>(DEFAULT_SORT);
  protected readonly pageSize = signal(20);

  protected readonly actionError = signal<string | null>(null);
  private readonly removal = new RowAction<VehicleIncidentListItem>({
    request: (incident) => this.incidentsService.remove(incident.id, ownedErrors()),
    name: (incident) => incidentName(incident.occurredAt),
    words: INCIDENT_WRITES.remove,
    success: 'Sinistro removido.',
    error: this.actionError,
    done: () => {
      this.loadTotals();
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

  protected readonly noun = ['sinistro', 'sinistros'] as const;
  protected readonly rows = computed(() => {
    const cars = this.vehiclesById();
    return this.items().map((i) => incidentRowView(i, cars.get(i.vehicleId), this.today));
  });
  /** Visual novo: os números da empresa ou do carro escolhido. Só carregam com a chave ligada. */
  protected readonly totals = new ListTotals<IncidentTotal>();
  protected readonly cards = computed(() => {
    const total = (key: IncidentTotal) => this.totals.of(key);
    if (this.vehicleFilter()) return incidentCountKpis(total, 'deste carro');
    return this.can.seesValues() ? incidentKpis(total) : incidentCountKpis(total, 'no total');
  });
  /** O carro não entra: os números já são dele. */
  private readonly otherFilters = computed(
    () =>
      this.typeFilter() !== '' ||
      this.insuranceFilter() !== '' ||
      this.from() !== '' ||
      this.to() !== '',
  );
  protected readonly filtered = computed(
    () =>
      this.resolutionFilter() !== '' ||
      (this.vehicleFilter() !== '' && !this.vehicleIdPrefilter()) ||
      this.otherFilters(),
  );
  protected readonly tabs = computed(() =>
    tabsWithCounts(INCIDENT_TABS, (key) => this.totals.of(key), !this.otherFilters()),
  );
  protected readonly vehicleChip = computed(() => this.vehicleQuery.label().replace(' · ', ', '));

  private readonly list = new ListLoad({
    page: this.page,
    // O carro (`?vehicleId=`) é lido pelo `VehicleQueryFilter`.
    readFilters: (url) => {
      this.resolutionFilter.set(url.oneOf('status', INCIDENT_TABS.map((t) => t.value), ''));
      this.typeFilter.set(url.oneOf('tipo', INCIDENT_TYPE_FILTER_OPTIONS.map((o) => o.value), ''));
      this.insuranceFilter.set(
        url.oneOf('seguro', INCIDENT_INSURANCE_FILTER_OPTIONS.map((o) => o.value), ''),
      );
      if (isDay(url.text('de'))) this.from.set(url.text('de'));
      if (isDay(url.text('ate'))) this.to.set(url.text('ate'));
      this.sort.set(url.oneOf('ordem', this.sortOptions().map((o) => o.value), DEFAULT_SORT));
    },
    filters: () => ({
      [VEHICLE_QUERY_PARAM]: this.vehicleIdPrefilter() ? '' : this.vehicleFilter(),
      status: this.resolutionFilter(),
      tipo: this.typeFilter(),
      seguro: this.insuranceFilter(),
      de: this.from(),
      ate: this.to(),
      ordem: this.sort() === DEFAULT_SORT ? '' : this.sort(),
    }),
    loadTotals: () => this.loadTotals(),
    request: (page) =>
      this.incidentsService.list({
        vehicleId: this.vehicleFilter() || undefined,
        incidentType: this.typeFilter() || undefined,
        resolutionStatus: this.resolutionFilter() || undefined,
        insuranceStatus: this.insuranceFilter() || undefined,
        from: this.from() || undefined,
        to: this.to() || undefined,
        sort: this.sort(),
        page,
        size: this.pageSize(),
      }),
    // O service já escreve a falha no seu signal `error`, que o template renderiza como banner —
    // reivindique para a rede de segurança não disparar um toast em cima.
    failed: (err) => this.apiErrors.claim(err),
  });

  ngOnInit(): void {
    const prefilter = this.vehicleIdPrefilter();
    this.vehicleFilter.set(prefilter || this.vehicleQuery.id());

    // No visual novo, com a foto, e sem trocar a lista da página Veículos.
    everyCar(this.vehiclesService, this.ui.on()).pipe(takeUntilDestroyed(this.life)).subscribe({
      next: (more) => this.vehicles.update((all) => [...all, ...more]),
      error: () => undefined,
    });

    this.list.start();
  }

  private loadTotals(): void {
    if (!this.ui.on()) return;
    const car = this.vehicleFilter() || undefined;
    this.totals.load(incidentTotalSources(this.incidentsService, car, !car && this.can.seesValues()));
  }

  protected onTab(tab: IncidentTab): void {
    this.resolutionFilter.set(tab);
    this.reload(0);
  }

  protected retry(): void {
    this.list.retry();
  }

  protected onFilterChange(): void {
    this.reload(0);
  }

  protected onVehicleChange(id: string): void {
    this.vehicleFilter.set(id);
    this.vehicleQuery.set(id);
    this.otherCar();
    this.reload(0);
  }

  /** The chip's "×": drops only the vehicle, keeps the other filters. */
  protected clearVehicle(): void {
    this.onVehicleChange('');
  }

  /** Os números na tela são de outro carro (ou da empresa). */
  private otherCar(): void {
    this.totals.clear();
    this.loadTotals();
  }

  protected clearFilters(): void {
    const hadCar = this.vehicleFilter() !== (this.vehicleIdPrefilter() ?? '');
    this.vehicleFilter.set(this.vehicleIdPrefilter() ?? '');
    if (!this.vehicleIdPrefilter()) this.vehicleQuery.clear();
    this.typeFilter.set('');
    this.resolutionFilter.set('');
    this.insuranceFilter.set('');
    this.from.set('');
    this.to.set('');
    this.sort.set(DEFAULT_SORT);
    if (hadCar) this.otherCar();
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

  protected formatPlate(plate: string): string {
    return formatPlate(plate);
  }

  protected askDelete(incident: VehicleIncidentListItem): void {
    this.removal.ask(incident);
  }

  protected cancelDelete(): void {
    this.removal.cancel();
  }

  protected confirmDelete(): void {
    this.removal.confirm();
  }
}
