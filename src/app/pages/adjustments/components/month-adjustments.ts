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
import { map, tap } from 'rxjs';

import { DockStore } from '../../../components/core/dock/dock.store';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { everyDriver } from '../../../components/lists/every-record';
import { ListCreate } from '../../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../../components/lists/list-kpis/list-kpis';
import { ListLoad } from '../../../components/lists/list-load';
import { ListMonth, MONTH_PARAM } from '../../../components/lists/list-month';
import { tabsWithCounts } from '../../../components/lists/list-tabs';
import {
  ListFilterSelect,
  ListPeriod,
  ListSummary,
  ListToolbar,
} from '../../../components/lists/list-toolbar/list-toolbar';
import { PeriodStepper } from '../../../components/owner-payouts/period-stepper';
import { PersonNamePipe } from '../../../pipes/person-name.pipe';
import { AdjustmentsService } from '../../../services/adjustments.service';
import { ApiErrorService } from '../../../services/api-error.service';
import { DriverService } from '../../../services/driver.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { NotificationService } from '../../../services/notification.service';
import { recordRights } from '../../../services/record-rights';
import {
  ADJUSTMENT_QUERY_MAX,
  type Adjustment,
  type AdjustmentListResponse,
  type AdjustmentStatusFilter,
} from '../../../types/adjustment.types';
import type { DriverListItem } from '../../../types/driver.types';
import { lastAdjustmentDueDate } from '../../../utils/adjustments-view';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { monthName } from '../../../utils/expenses-view';
import { ADJUSTMENT_TABS, adjustmentKpis, adjustmentRowView } from '../adjustment-list-view';
import { AdjustmentRecords } from './adjustment-records';

const PAGE_SIZE = 20;

/**
 * The adjustments of a month (by due date) in the new look, on the recipe of the lists. The cards
 * (of the whole month) and the tab counts (which the server narrows by driver and search) come with
 * each answer. No cancel, mark as paid or issue again: the owner's decision, as on today's page.
 */
@Component({
  selector: 'app-month-adjustments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AdjustmentRecords,
    DefaultPageLayout,
    ListCreate,
    ListFilterSelect,
    ListKpiCards,
    ListPeriod,
    ListSummary,
    ListToolbar,
    PeriodStepper,
    PersonNamePipe,
  ],
  templateUrl: './month-adjustments.html',
})
export class MonthAdjustments implements OnInit {
  private readonly service = inject(AdjustmentsService);
  private readonly driverService = inject(DriverService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly notifications = inject(NotificationService);
  private readonly life = inject(DestroyRef);
  protected readonly dock = inject(DockStore);
  protected readonly can = recordRights('CHARGES');
  private readonly today = todayInBusinessTz();

  protected readonly noun = ['ajuste', 'ajustes'] as const;
  protected readonly month = new ListMonth(
    this.today.slice(0, 7),
    lastAdjustmentDueDate(this.today).slice(0, 7),
  );
  protected readonly status = signal<AdjustmentStatusFilter>('ALL');
  protected readonly driverId = signal('');
  /** Never in the address: it may be the name of a driver. */
  protected readonly query = signal('');

  protected readonly data = signal<AdjustmentListResponse | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly drivers = signal<readonly DriverListItem[]>([]);
  protected readonly copying = signal(false);

  protected readonly page = computed(() => this.data()?.page.page ?? 0);
  protected readonly total = computed(() => this.data()?.page.total ?? 0);
  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  protected readonly rows = computed(() =>
    (this.data()?.page.content ?? []).map((a) => adjustmentRowView(a, this.today)),
  );
  protected readonly cards = computed(() => adjustmentKpis(this.data()?.summary ?? null));
  protected readonly tabs = computed(() => {
    const counts = this.data()?.statusCounts;
    const keys = new Map(ADJUSTMENT_TABS.map((t) => [t.value, t.count]));
    return tabsWithCounts(ADJUSTMENT_TABS, (tab) => counts?.[keys.get(tab)!] ?? null, true);
  });
  protected readonly filtered = computed(
    () => this.status() !== 'ALL' || this.driverId() !== '' || this.query() !== '',
  );
  protected readonly emptyText = computed(
    () =>
      `Nenhum ajuste em ${monthName(this.month.value())}. Cobre de um motorista um valor fora das ` +
      'parcelas do aluguel, como combustível na devolução. Ele paga por Pix.',
  );

  private readonly list = new ListLoad({
    page: this.page,
    readFilters: (url) => {
      this.month.read(url);
      this.status.set(url.oneOf('status', ADJUSTMENT_TABS.map((t) => t.value), 'ALL'));
      this.driverId.set(url.id('motorista'));
    },
    filters: () => ({
      [MONTH_PARAM]: this.month.param(),
      status: this.status() === 'ALL' ? '' : this.status(),
      motorista: this.driverId(),
    }),
    // They come with the list.
    loadTotals: () => undefined,
    request: (page) => {
      this.loading.set(true);
      this.error.set(null);
      return this.service
        .list({
          month: this.month.value(),
          status: this.status(),
          driverId: this.driverId(),
          q: this.query(),
          page,
          size: PAGE_SIZE,
        })
        .pipe(
          tap((answer) => this.data.set(answer)),
          map((answer) => answer.page),
        );
    },
    answered: () => this.loading.set(false),
    failed: (err) => {
      this.apiErrors.claim(err);
      this.data.set(null);
      this.loading.set(false);
      this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os ajustes.'));
    },
  });

  ngOnInit(): void {
    everyDriver(this.driverService, { sort: 'name_asc' })
      .pipe(takeUntilDestroyed(this.life))
      .subscribe({
        next: (res) => this.drivers.set(res.content),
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

  protected step(delta: 1 | -1): void {
    if (!this.month.step(delta)) return;
    // The numbers on screen are of the month before.
    this.data.set(null);
    this.reload();
  }

  protected onStatus(status: AdjustmentStatusFilter): void {
    this.status.set(status);
    this.reload();
  }

  protected onQuery(text: string): void {
    const query = text.trim().slice(0, ADJUSTMENT_QUERY_MAX);
    if (query === this.query()) return;
    this.query.set(query);
    this.reload();
  }

  protected clearFilters(): void {
    this.status.set('ALL');
    this.driverId.set('');
    this.query.set('');
    this.reload();
  }

  protected copyPix(a: Adjustment): void {
    if (!a.rentalId || !a.chargeId || this.copying()) return;
    this.copying.set(true);
    this.service
      .pix(a.rentalId, a.chargeId, ownedErrors())
      .pipe(takeUntilDestroyed(this.life))
      .subscribe({
        next: async (payload) => {
          try {
            await navigator.clipboard.writeText(payload);
            this.notifications.success('Pix copia-e-cola copiado.');
          } catch {
            this.notifications.error('Não foi possível copiar. Abra o ajuste e tente de novo.');
          }
          this.copying.set(false);
        },
        error: (err: unknown) => {
          this.copying.set(false);
          this.notifications.error(this.apiErrors.messageFor(err, 'Não foi possível obter o Pix.'));
        },
      });
  }
}
