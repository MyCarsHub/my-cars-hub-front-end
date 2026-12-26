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
import { tap } from 'rxjs';

import { DockStore } from '../../../components/core/dock/dock.store';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { everyCar } from '../../../components/lists/every-car';
import { ListCreate } from '../../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../../components/lists/list-kpis/list-kpis';
import { ListLoad } from '../../../components/lists/list-load';
import { tabsWithCounts } from '../../../components/lists/list-tabs';
import {
  ListPeriod,
  ListSummary,
  ListToolbar,
} from '../../../components/lists/list-toolbar/list-toolbar';
import { ListTotals } from '../../../components/lists/list-totals';
import { PeriodStepper } from '../../../components/owner-payouts/period-stepper';
import { ApiErrorService } from '../../../services/api-error.service';
import { FleetFinanceService } from '../../../services/fleet-finance.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { recordRights } from '../../../services/record-rights';
import { VehiclesService } from '../../../services/vehicles.service';
import type { IpvaFleetRow } from '../../../types/fleet-finance.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { ipvaYearOptions } from '../ipva-fleet-list';
import {
  IPVA_TABS,
  type IpvaTab,
  type IpvaTotal,
  ipvaKpis,
  ipvaTotalSources,
  vehiclesText,
} from '../ipva-list-kpis';
import { ipvaRowView } from '../ipva-row';
import { AddIpvaSheet } from './add-ipva-sheet';
import { IpvaRecords } from './ipva-records';

const PAGE_SIZE = 20;

/**
 * The IPVA of the fleet, one year at a time, in the new look, on the recipe of the lists. The
 * server brings what is late first and what is paid last. Today's look stays in `ipva-fleet.html`.
 */
@Component({
  selector: 'app-fleet-ipva',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AddIpvaSheet,
    DefaultPageLayout,
    IpvaRecords,
    ListCreate,
    ListKpiCards,
    ListPeriod,
    ListSummary,
    ListToolbar,
    PeriodStepper,
  ],
  templateUrl: './fleet-ipva.html',
})
export class FleetIpva implements OnInit {
  private readonly service = inject(FleetFinanceService);
  private readonly vehicles = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly life = inject(DestroyRef);
  protected readonly dock = inject(DockStore);
  private readonly today = todayInBusinessTz();
  private readonly currentYear = Number(this.today.slice(0, 4));
  /** The years of today's page, from the newest to the oldest. */
  private readonly years = ipvaYearOptions(this.currentYear);

  protected readonly can = recordRights('EXPENSES');
  protected readonly noun = ['veículo', 'veículos'] as const;
  protected readonly year = signal(this.currentYear);
  protected readonly direction = signal(0);
  protected readonly canNext = computed(() => this.year() < this.years[0]);
  protected readonly canPrev = computed(() => this.year() > this.years[this.years.length - 1]);

  /** Never in the address. */
  protected readonly query = signal('');
  protected readonly status = signal<IpvaTab>('');
  protected readonly filtered = computed(() => this.query() !== '' || this.status() !== '');
  protected readonly adding = signal(false);

  private readonly items = signal<readonly IpvaFleetRow[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(0);
  protected readonly total = signal(0);
  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));

  private readonly cars = signal<ReadonlyMap<string, VehicleListItem>>(new Map());
  protected readonly rows = computed(() =>
    this.items().map((row) => ipvaRowView(row, this.cars().get(row.vehicleId), this.today)),
  );

  protected readonly totals = new ListTotals<IpvaTotal>();
  private readonly days = new ListTotals<'nextDue', string>();
  protected readonly cards = computed(() =>
    ipvaKpis((key) => this.totals.of(key), this.days.of('nextDue'), this.today),
  );
  protected readonly tabs = computed(() =>
    tabsWithCounts(IPVA_TABS, (tab) => this.totals.of(tab), this.query() === ''),
  );
  protected readonly subtitle = computed(() => {
    const n = this.totals.of('');
    return n === null ? '' : `${vehiclesText(n)} em ${this.year()}`;
  });

  private readonly list = new ListLoad({
    page: this.page,
    readFilters: (url) => {
      const years = this.years.map(String);
      this.year.set(Number(url.oneOf('ano', years, String(this.currentYear))));
      this.status.set(url.oneOf('status', IPVA_TABS.map((t) => t.value), ''));
    },
    filters: () => ({
      ano: this.year() === this.currentYear ? '' : String(this.year()),
      status: this.status(),
    }),
    loadTotals: () => this.loadTotals(),
    request: (page) => {
      this.loading.set(true);
      this.error.set(null);
      return this.service
        .ipvaList(
          {
            year: this.year(),
            status: this.status() || undefined,
            q: this.query() || undefined,
            page,
            size: PAGE_SIZE,
          },
          ownedErrors(),
        )
        .pipe(
          tap((res) => {
            this.items.set(res.content ?? []);
            this.total.set(res.total ?? 0);
            this.page.set(res.page ?? page);
            this.loading.set(false);
          }),
        );
    },
    failed: (err) => {
      this.items.set([]);
      this.total.set(0);
      this.loading.set(false);
      this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o IPVA da frota.'));
    },
  });

  ngOnInit(): void {
    everyCar(this.vehicles, true)
      .pipe(takeUntilDestroyed(this.life))
      .subscribe({
        next: (cars) => this.cars.update((all) => new Map([...all, ...cars.map((c) => [c.id, c] as const)])),
        error: (err: unknown) => this.apiErrors.claim(err),
      });
    this.list.start();
  }

  protected step(delta: 1 | -1): void {
    if (delta > 0 ? !this.canNext() : !this.canPrev()) return;
    this.direction.set(delta);
    this.year.update((year) => year + delta);
    // The numbers and the rows on screen are of another year.
    this.items.set([]);
    this.totals.clear();
    this.days.clear();
    this.loadTotals();
    this.reload();
  }

  protected onQuery(text: string): void {
    const query = text.trim();
    if (query === this.query()) return;
    this.query.set(query);
    this.reload();
  }

  protected onTab(tab: IpvaTab): void {
    this.status.set(tab);
    this.reload();
  }

  protected clearFilters(): void {
    this.query.set('');
    this.status.set('');
    this.reload();
  }

  protected reload(page = 0): void {
    this.list.reload(page);
  }

  protected retry(): void {
    this.list.retry();
  }

  protected added(): void {
    this.reload();
    this.loadTotals();
  }

  private loadTotals(): void {
    const { totals, days } = ipvaTotalSources(this.service, this.year());
    this.totals.load(totals);
    this.days.load(days);
  }
}
