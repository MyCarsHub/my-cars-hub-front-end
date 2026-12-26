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
import { InsurancesService } from '../../../services/insurances.service';
import { recordRights } from '../../../services/record-rights';
import { VehiclesService } from '../../../services/vehicles.service';
import type { VehiclePickerFilter } from '../../../types/fleet-finance.types';
import type { InsuranceListItem } from '../../../types/insurance.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import {
  INSURANCE_TABS,
  type InsuranceTab,
  type InsuranceTotal,
  insuranceKpis,
  insuranceTotalSources,
} from '../insurance-list-kpis';
import { EXPIRING_OPTIONS, type ExpiringWindow, INSURANCE_SORT_OPTIONS } from '../insurance-options';
import { INSURANCE_CANCEL, INSURANCE_REMOVE, insuranceRowView } from '../insurance-row';
import { InsuranceRecords } from './insurance-records';

/** What ends first comes first. */
const DEFAULT_SORT = 'end_date_asc';

/**
 * The policies of the company, or of one car (`lockedCar`), in the new look, on the recipe of the
 * lists. Today's look stays in `insurances-list.html`.
 */
@Component({
  selector: 'app-fleet-insurances',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    ConfirmDialog,
    DefaultPageLayout,
    InsuranceRecords,
    ListCreate,
    ListFilterSelect,
    ListKpiCards,
    ListSummary,
    ListToolbar,
    PickVehicleSheet,
    VehicleFilterChip,
  ],
  providers: [VehicleQueryFilter],
  templateUrl: './fleet-insurances.html',
})
export class FleetInsurances implements OnInit {
  private readonly service = inject(InsurancesService);
  private readonly vehicles = inject(VehiclesService);
  private readonly fleet = inject(FleetFinanceService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly life = inject(DestroyRef);
  private readonly picked = inject(VehicleQueryFilter);

  /** The car of the page around this list; empty = every car, and the person may filter by one. */
  readonly lockedCar = input('');

  protected readonly can = recordRights('EXPENSES');
  protected readonly noun = ['apólice', 'apólices'] as const;
  protected readonly sorts = INSURANCE_SORT_OPTIONS;
  protected readonly windows = EXPIRING_OPTIONS;
  protected readonly withoutInsurance: VehiclePickerFilter = { kind: 'withoutActiveInsurance' };

  protected readonly loading = this.service.loading;
  protected readonly error = this.service.error;
  protected readonly page = this.service.page;
  protected readonly total = this.service.total;
  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.total() / (this.service.size() || 1))),
  );

  protected readonly status = signal<InsuranceTab>('');
  /** The server takes a window or a situation, never both: choosing one clears the other. */
  protected readonly expiring = signal<ExpiringWindow>('');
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
    this.service.insurances().map((i) => insuranceRowView(i, this.carsById().get(i.vehicleId))),
  );
  protected readonly totals = new ListTotals<InsuranceTotal>();
  protected readonly cards = computed(() => insuranceKpis((key) => this.totals.of(key)));
  // The numbers follow the car; the window of expiry is the one filter they do not know.
  protected readonly tabs = computed(() =>
    tabsWithCounts(INSURANCE_TABS, (tab) => this.totals.of(tab), this.expiring() === ''),
  );
  protected readonly filtered = computed(
    () => this.status() !== '' || this.expiring() !== '' || this.picked.id() !== '',
  );

  protected readonly actionError = signal<string | null>(null);
  protected readonly cancelation = new RowAction<InsuranceListItem>({
    // The server takes a day from the start of the policy to today.
    request: (i) =>
      this.service.cancel(i.vehicleId, i.id, { cancelledDate: todayInBusinessTz() }, ownedErrors()),
    name: (i) => `Apólice de ${formatPlate(i.vehiclePlate)}`,
    words: INSURANCE_CANCEL,
    success: 'Apólice cancelada.',
    error: this.actionError,
    done: () => this.again(),
  });
  protected readonly removal = new RowAction<InsuranceListItem>({
    request: (i) => this.service.remove(i.vehicleId, i.id, ownedErrors()),
    name: (i) => `Apólice de ${formatPlate(i.vehiclePlate)}`,
    words: INSURANCE_REMOVE,
    success: 'Apólice excluída.',
    error: this.actionError,
    done: () => this.again(),
  });

  private readonly list = new ListLoad({
    page: this.page,
    readFilters: (url) => {
      this.status.set(url.oneOf('status', INSURANCE_TABS.map((t) => t.value), ''));
      // With a situation in the address, the window of an old link is left out.
      this.expiring.set(
        this.status() ? '' : url.oneOf('vence', EXPIRING_OPTIONS.map((o) => o.value), ''),
      );
      this.sort.set(url.oneOf('ordem', INSURANCE_SORT_OPTIONS.map((o) => o.value), DEFAULT_SORT));
    },
    filters: () => ({
      [VEHICLE_QUERY_PARAM]: this.picked.id(),
      status: this.status(),
      vence: this.expiring(),
      ordem: this.sort() === DEFAULT_SORT ? '' : this.sort(),
    }),
    loadTotals: () => this.loadTotals(),
    request: (page) =>
      this.service.list({
        vehicleId: this.vehicleId() || undefined,
        status: this.status() || undefined,
        expiringInDays: this.expiring() ? Number(this.expiring()) : null,
        sort: this.sort(),
        page,
        size: 20,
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

  protected onTab(tab: InsuranceTab): void {
    this.status.set(tab);
    this.expiring.set('');
    this.reload();
  }

  protected onExpiring(days: ExpiringWindow): void {
    this.expiring.set(days);
    if (days) this.status.set('');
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
    this.expiring.set('');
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
    this.totals.load(insuranceTotalSources(this.service, this.fleet, this.vehicleId()));
  }
}
