import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { everyCar } from '../../../components/lists/every-car';
import { ListCreate } from '../../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../../components/lists/list-kpis/list-kpis';
import { ListLoad } from '../../../components/lists/list-load';
import { tabsWithCounts } from '../../../components/lists/list-tabs';
import {
  ListFilterSelect,
  ListSummary,
  ListToolbar,
} from '../../../components/lists/list-toolbar/list-toolbar';
import { ListTotals } from '../../../components/lists/list-totals';
import { VehicleFilterChip } from '../../../components/lists/vehicle-filter-chip/vehicle-filter-chip';
import {
  VEHICLE_QUERY_PARAM,
  VehicleQueryFilter,
} from '../../../components/lists/vehicle-filter-chip/vehicle-query-filter';
import { ApiErrorService } from '../../../services/api-error.service';
import { InspectionsService } from '../../../services/inspections.service';
import { VehiclesService } from '../../../services/vehicles.service';
import {
  INSPECTION_SEARCH_MAX_LENGTH,
  type InspectionKind,
  type InspectionSort,
} from '../../../types/inspection.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatModel, formatPlate } from '../../../utils/display-format';
import { AccessService } from '../../../services/access.service';
import { recordRights } from '../../../services/record-rights';
import { ROUTE_ACCESS } from '../../../services/route-access';
import { INSPECTION_KIND_LABELS } from '../../../utils/status-maps';
import {
  INSPECTION_TABS,
  type InspectionTab,
  inspectionKpis,
  inspectionTotalSources,
} from '../inspection-list-kpis';
import { inspectionRowView } from '../inspection-row';
import { InspectionSchedulesBlock } from '../inspection-schedules-block/inspection-schedules-block';
import { InspectionRecords } from './inspection-records';
import { StartInspectionSheet } from './start-inspection-sheet';

const KINDS: readonly InspectionKind[] = ['CHECKOUT', 'CHECKIN', 'FLEET'];
const NEWEST: InspectionSort = 'date,desc';
const OLDEST: InspectionSort = 'date,asc';

/**
 * The inspections of the company (owner and manager) in the new look, on the recipe of the lists.
 * The driver has another page, and today's look stays in `inspections-list.html`.
 * The car (`?vehicleId=`) comes from the `VehicleQueryFilter` of the page around this one.
 */
@Component({
  selector: 'app-company-inspections',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DefaultPageLayout,
    InspectionRecords,
    InspectionSchedulesBlock,
    ListCreate,
    ListFilterSelect,
    ListKpiCards,
    ListSummary,
    ListToolbar,
    StartInspectionSheet,
    VehicleFilterChip,
  ],
  templateUrl: './company-inspections.html',
})
export class CompanyInspections implements OnInit {
  private readonly service = inject(InspectionsService);
  private readonly vehicles = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly life = inject(DestroyRef);
  private readonly car = inject(VehicleQueryFilter);
  private readonly today = todayInBusinessTz();
  protected readonly can = recordRights('INSPECTIONS');
  /** The schedule of the fleet is a setting of the company: the team never reads it. */
  private readonly access = inject(AccessService);
  protected readonly setsUp = computed(() => this.access.admits(ROUTE_ACCESS.settings));

  protected readonly kinds = KINDS.map((value) => ({ value, label: INSPECTION_KIND_LABELS[value] }));
  protected readonly oldest = OLDEST;
  protected readonly newest = NEWEST;
  protected readonly noun = ['vistoria', 'vistorias'] as const;

  protected readonly loading = this.service.loading;
  protected readonly error = this.service.error;
  protected readonly page = this.service.page;
  protected readonly total = this.service.total;
  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.total() / (this.service.size() || 1))),
  );

  /** Never in the address: it may be the name of a driver. */
  protected readonly query = signal('');
  protected readonly status = signal<InspectionTab>('');
  protected readonly kind = signal<InspectionKind | ''>('');
  protected readonly sort = signal<InspectionSort>(NEWEST);

  protected readonly cars = signal<readonly VehicleListItem[]>([]);
  /** For "Vistorias automáticas", which reads the plate from the start of the name. */
  protected readonly carOptions = computed(() =>
    this.cars().map((v) => ({
      id: v.id,
      label: [formatPlate(v.plate), formatModel(v.model)].filter(Boolean).join(' - '),
      motorcycle: v.type === 'MOTORCYCLE',
    })),
  );
  protected readonly starting = signal(false);

  protected readonly rows = computed(() => {
    const cars = new Map(this.cars().map((v) => [v.id, v]));
    return this.service.items().map((i) => inspectionRowView(i, cars.get(i.vehicleId), this.today, this.can.change()));
  });

  protected readonly totals = new ListTotals<InspectionTab>();
  protected readonly cards = computed(() => inspectionKpis((key) => this.totals.of(key), this.can.change()));
  private readonly otherFilters = computed(() => this.query() !== '' || this.kind() !== '');
  protected readonly tabs = computed(() =>
    tabsWithCounts(INSPECTION_TABS, (key) => this.totals.of(key), !this.otherFilters()),
  );
  protected readonly filtered = computed(
    () => this.otherFilters() || this.status() !== '' || this.car.id() !== '',
  );
  protected readonly vehicleChip = computed(() => this.car.label().replace(' · ', ', '));

  private readonly list = new ListLoad({
    page: this.page,
    readFilters: (url) => {
      this.status.set(url.oneOf('status', INSPECTION_TABS.map((t) => t.value), ''));
      this.kind.set(url.oneOf('tipo', KINDS, ''));
      this.sort.set(url.oneOf('ordem', [OLDEST], NEWEST));
    },
    filters: () => ({
      [VEHICLE_QUERY_PARAM]: this.car.id(),
      status: this.status(),
      tipo: this.kind(),
      ordem: this.sort() === NEWEST ? '' : this.sort(),
    }),
    loadTotals: () => this.loadTotals(),
    request: (page) =>
      this.service.list({
        page,
        vehicleId: this.car.id() || null,
        kind: this.kind() || null,
        status: this.status() || null,
        q: this.query() || null,
        sort: this.sort(),
      }),
    // The service already wrote the failure into `error`, which the list shows.
    failed: (err) => this.apiErrors.claim(err),
  });

  ngOnInit(): void {
    everyCar(this.vehicles, true)
      .pipe(takeUntilDestroyed(this.life))
      .subscribe({
        next: (cars) => this.cars.update((all) => [...all, ...cars]),
        error: (err: unknown) => this.apiErrors.claim(err),
      });
    this.list.start();
  }

  protected reload(page = 0): void {
    this.list.reload(page);
  }

  protected retry(): void {
    this.list.retry();
  }

  protected onQuery(text: string): void {
    const query = text.trim().slice(0, INSPECTION_SEARCH_MAX_LENGTH);
    if (query === this.query()) return;
    this.query.set(query);
    this.reload();
  }

  protected onTab(tab: InspectionTab): void {
    this.status.set(tab);
    this.reload();
  }

  protected clearVehicle(): void {
    this.car.clear();
    this.reload();
    this.loadTotals();
  }

  protected clearFilters(): void {
    this.query.set('');
    this.status.set('');
    this.kind.set('');
    this.sort.set(NEWEST);
    if (this.car.id()) this.clearVehicle();
    else this.reload();
  }

  private loadTotals(): void {
    this.totals.load(inspectionTotalSources(this.service, this.car.id()));
  }
}
