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

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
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
import { RowAction } from '../../../components/lists/row-action';
import { VehicleFilterChip } from '../../../components/lists/vehicle-filter-chip/vehicle-filter-chip';
import {
  VEHICLE_QUERY_PARAM,
  VehicleQueryFilter,
} from '../../../components/lists/vehicle-filter-chip/vehicle-query-filter';
import { PickVehicleSheet } from '../../../components/vehicles/vehicle-picker/pick-vehicle-sheet';
import { ApiErrorService } from '../../../services/api-error.service';
import { FleetFinanceService } from '../../../services/fleet-finance.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { recordRights } from '../../../services/record-rights';
import { VehiclesService } from '../../../services/vehicles.service';
import type { VehiclePickerFilter } from '../../../types/fleet-finance.types';
import type { FinancingListItem, VehicleListItem } from '../../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import {
  FINANCING_TABS,
  type FinancingTab,
  type FinancingTotal,
  financingKpis,
  financingTotalSources,
} from '../financing-list-kpis';
import { FINANCING_PAY_OFF, FINANCING_REMOVE, financingRowView } from '../financing-row';
import { FINANCING_SORT_OPTIONS } from '../financing-sorts';
import { FinancingRecords } from './financing-records';

const DEFAULT_SORT = FINANCING_SORT_OPTIONS[0].value;

/**
 * The financings of the company, or of one car (`lockedCar`), in the new look, on the recipe of the
 * lists. Today's look stays in `financings-list.html`.
 */
@Component({
  selector: 'app-fleet-financings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    ConfirmDialog,
    DefaultPageLayout,
    FinancingRecords,
    ListCreate,
    ListFilterSelect,
    ListKpiCards,
    ListSummary,
    ListToolbar,
    PickVehicleSheet,
    VehicleFilterChip,
  ],
  providers: [VehicleQueryFilter],
  templateUrl: './fleet-financings.html',
})
export class FleetFinancings implements OnInit {
  private readonly service = inject(VehiclesService);
  private readonly fleet = inject(FleetFinanceService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly life = inject(DestroyRef);
  private readonly picked = inject(VehicleQueryFilter);

  /** The car of the page around this list; empty = every car, and the person may filter by one. */
  readonly lockedCar = input('');

  protected readonly can = recordRights('EXPENSES');
  protected readonly noun = ['financiamento', 'financiamentos'] as const;
  protected readonly sorts = FINANCING_SORT_OPTIONS;
  protected readonly withoutFinancing: VehiclePickerFilter = { kind: 'withoutActiveFinancing' };

  protected readonly loading = this.service.financingsLoading;
  protected readonly error = this.service.financingsError;
  protected readonly page = this.service.financingsPage;
  protected readonly total = this.service.financingsTotal;
  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.total() / (this.service.financingsSize() || 1))),
  );

  protected readonly status = signal<FinancingTab>('');
  protected readonly sort = signal<string>(DEFAULT_SORT);
  protected readonly vehicleId = computed(() => this.lockedCar() || this.picked.id());
  protected readonly adding = signal(false);

  protected readonly cars = signal<readonly VehicleListItem[]>([]);
  private readonly carsById = computed(() => new Map(this.cars().map((v) => [v.id, v])));
  /** "TST-0A10, Chevrolet Onix", under the title of the list of one car. */
  protected readonly carLine = computed(() => {
    const car = this.carsById().get(this.lockedCar());
    return car ? this.carName(car) : '';
  });
  protected readonly vehicleChip = computed(() => this.picked.label().replace(' · ', ', '));

  protected readonly rows = computed(() =>
    this.service.financings().map((f) => financingRowView(f, this.carsById().get(f.vehicleId))),
  );
  protected readonly totals = new ListTotals<FinancingTotal>();
  protected readonly cards = computed(() => financingKpis((key) => this.totals.of(key)));
  // The numbers follow the car, so no other filter can make the counts lie.
  protected readonly tabs = computed(() =>
    tabsWithCounts(FINANCING_TABS, (tab) => this.totals.of(tab), true),
  );
  protected readonly filtered = computed(() => this.status() !== '' || this.picked.id() !== '');

  protected readonly actionError = signal<string | null>(null);
  protected readonly payOff = new RowAction<FinancingListItem>({
    request: (f) => this.service.markPaidOff(f.vehicleId, f.id, {}, ownedErrors()),
    name: (f) => `Financiamento de ${formatPlate(f.vehiclePlate)}`,
    words: FINANCING_PAY_OFF,
    success: 'Financiamento quitado.',
    error: this.actionError,
    done: () => this.again(),
  });
  protected readonly removal = new RowAction<FinancingListItem>({
    request: (f) => this.service.deleteFinancing(f.vehicleId, f.id, ownedErrors()),
    name: (f) => `Financiamento de ${formatPlate(f.vehiclePlate)}`,
    words: FINANCING_REMOVE,
    success: 'Financiamento excluído.',
    error: this.actionError,
    done: () => this.again(),
  });

  private readonly list = new ListLoad({
    page: this.page,
    readFilters: (url) => {
      this.status.set(url.oneOf('status', FINANCING_TABS.map((t) => t.value), ''));
      this.sort.set(url.oneOf('ordem', FINANCING_SORT_OPTIONS.map((o) => o.value), DEFAULT_SORT));
    },
    filters: () => ({
      [VEHICLE_QUERY_PARAM]: this.picked.id(),
      status: this.status(),
      ordem: this.sort() === DEFAULT_SORT ? '' : this.sort(),
    }),
    loadTotals: () => this.loadTotals(),
    request: (page) =>
      this.service.listFleetFinancings({
        vehicleId: this.vehicleId() || undefined,
        status: this.status() || undefined,
        sort: this.sort(),
        page,
        size: 20,
      }),
    // The service already wrote the failure into `financingsError`, which the list shows.
    failed: (err) => this.apiErrors.claim(err),
  });

  ngOnInit(): void {
    everyCar(this.service, true)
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

  protected onTab(tab: FinancingTab): void {
    this.status.set(tab);
    this.reload();
  }

  protected onVehicle(id: string): void {
    if (id === this.picked.id()) return;
    this.picked.set(id);
    this.totals.clear();
    this.loadTotals();
    this.reload();
  }

  protected clearFilters(): void {
    this.status.set('');
    this.sort.set(DEFAULT_SORT);
    if (this.picked.id()) this.onVehicle('');
    else this.reload();
  }

  protected carName(car: VehicleListItem): string {
    return [formatPlate(car.plate), formatVehicleLabel(car.brand, car.model)].filter(Boolean).join(', ');
  }

  private again(): void {
    this.reload(this.page());
    this.loadTotals();
  }

  private loadTotals(): void {
    this.totals.load(financingTotalSources(this.service, this.fleet, this.vehicleId()));
  }
}
