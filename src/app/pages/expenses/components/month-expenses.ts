import { HttpErrorResponse } from '@angular/common/http';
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
import type { Subscription } from 'rxjs';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { ConfirmDialog } from '../../../components/core/confirm-dialog/confirm-dialog';
import { DockStore } from '../../../components/core/dock/dock.store';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { everyCar } from '../../../components/lists/every-car';
import { ListCreate } from '../../../components/lists/list-create/list-create';
import { ListKpiCards } from '../../../components/lists/list-kpis/list-kpis';
import { ListMonth, MONTH_PARAM } from '../../../components/lists/list-month';
import { tabsWithCounts } from '../../../components/lists/list-tabs';
import {
  ListFilterSelect,
  ListPeriod,
  ListSummary,
  ListToolbar,
} from '../../../components/lists/list-toolbar/list-toolbar';
import { ListUrl } from '../../../components/lists/list-url';
import { RowAction } from '../../../components/lists/row-action';
import { VehicleFilterChip } from '../../../components/lists/vehicle-filter-chip/vehicle-filter-chip';
import {
  VEHICLE_QUERY_PARAM,
  VehicleQueryFilter,
} from '../../../components/lists/vehicle-filter-chip/vehicle-query-filter';
import { PeriodStepper } from '../../../components/owner-payouts/period-stepper';
import { ApiErrorService } from '../../../services/api-error.service';
import { ExpensesService } from '../../../services/expenses.service';
import { ownedErrors } from '../../../services/http-errors.context';
import { recordRights } from '../../../services/record-rights';
import { clip } from '../../../services/record-write';
import { VehiclesService } from '../../../services/vehicles.service';
import { formatBRL } from '../../../types/dashboard.types';
import {
  EXPENSE_CATEGORY_OPTIONS,
  type Expense,
  type ExpenseCategoryKey,
} from '../../../types/expense.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import {
  categoryCounts,
  filterExpenses,
  lastExpenseMonth,
  monthName,
} from '../../../utils/expenses-view';
import { expenseKpis } from '../expense-list-kpis';
import { EXPENSE_REMOVE, expenseRowView } from '../expense-row';
import { ExpenseRecords } from './expense-records';

const PAGE_SIZE = 20;

type Category = ExpenseCategoryKey | 'ALL';
const CATEGORIES: readonly Category[] = ['ALL', ...EXPENSE_CATEGORY_OPTIONS.map((o) => o.value)];

/**
 * The expenses of a month in the new look, on the recipe of the lists. Like today's page
 * (`expenses-list.html`), it loads the whole month, so the cards are true, and the search, the
 * category and the pages work on what is here; the month and the car ask the server again.
 */
@Component({
  selector: 'app-month-expenses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    ConfirmDialog,
    DefaultPageLayout,
    ExpenseRecords,
    ListCreate,
    ListFilterSelect,
    ListKpiCards,
    ListPeriod,
    ListSummary,
    ListToolbar,
    PeriodStepper,
    VehicleFilterChip,
  ],
  templateUrl: './month-expenses.html',
})
export class MonthExpenses implements OnInit {
  private readonly service = inject(ExpensesService);
  private readonly vehicles = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly life = inject(DestroyRef);
  private readonly car = inject(VehicleQueryFilter);
  protected readonly dock = inject(DockStore);
  protected readonly can = recordRights('EXPENSES');
  private readonly url = new ListUrl();
  private readonly today = todayInBusinessTz();
  private request: Subscription | null = null;

  protected readonly noun = ['gasto', 'gastos'] as const;
  protected readonly month = new ListMonth(this.today.slice(0, 7), lastExpenseMonth(this.today));
  protected readonly category = signal<Category>('ALL');
  /** Never in the address: a description may name a person. */
  protected readonly query = signal('');
  protected readonly page = signal(0);
  protected readonly vehicleId = this.car.id;

  /** Every expense of the month; `null` until it answers, and when it fails. */
  protected readonly items = signal<readonly Expense[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly cars = signal<readonly VehicleListItem[]>([]);

  protected readonly actionError = signal<string | null>(null);
  protected readonly removal = new RowAction<Expense>({
    request: (expense) => this.service.remove(expense.id, ownedErrors()),
    name: (expense) => `Gasto ${clip(expense.description)}`,
    words: EXPENSE_REMOVE,
    success: 'Gasto excluído.',
    error: this.actionError,
    done: () => this.load(),
    // Already deleted somewhere else: the row leaves the list.
    failed: (err) => {
      if (err instanceof HttpErrorResponse && err.status === 404) this.load();
    },
  });

  protected readonly cards = computed(() => expenseKpis(this.items(), this.vehicleId() !== ''));
  protected readonly tabs = computed(() => {
    const counts = new Map(categoryCounts(this.items() ?? []).map((c) => [c.value, c.count]));
    return tabsWithCounts(
      categoryCounts([]),
      (key) => counts.get(key) ?? null,
      this.items() !== null && !this.query(),
    );
  });
  private readonly found = computed(() =>
    filterExpenses(this.items() ?? [], {
      category: this.category(),
      vehicleId: this.vehicleId(),
      query: this.query(),
    }),
  );
  protected readonly total = computed(() => this.found().length);
  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  protected readonly rows = computed(() =>
    this.found()
      .slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE)
      .map(expenseRowView),
  );
  private readonly narrowed = computed(() => this.query() !== '' || this.category() !== 'ALL');
  protected readonly filtered = computed(() => this.narrowed() || this.vehicleId() !== '');
  /** Under the list, as on today's page: what the rows found add up to. */
  protected readonly sum = computed(() => {
    const cents = this.found().reduce((all, e) => all + e.amountCents, 0);
    return `${this.narrowed() ? 'Total com estes filtros' : 'Total do período'}: ${formatBRL(cents)}`;
  });
  protected readonly emptyText = computed(
    () =>
      `Nenhum gasto em ${monthName(this.month.value())}. Manutenção, multa, IPVA, seguro e ` +
      'financiamento têm página própria.',
  );
  protected readonly vehicleChip = computed(() => this.car.label().replace(' · ', ', '));

  ngOnInit(): void {
    this.month.read(this.url);
    this.category.set(this.url.oneOf('categoria', CATEGORIES, 'ALL'));
    this.url.remember();
    everyCar(this.vehicles, true)
      .pipe(takeUntilDestroyed(this.life))
      .subscribe({
        next: (cars) => this.cars.update((all) => [...all, ...cars]),
        error: (err: unknown) => this.apiErrors.claim(err),
      });
    // Month, category, car and page stay: only the rows and the numbers are read again.
    this.service.undone$.pipe(takeUntilDestroyed(this.life)).subscribe(() => this.load());
    this.load(this.url.page());
  }

  protected step(delta: 1 | -1): void {
    if (!this.month.step(delta)) return;
    this.category.set('ALL');
    this.ask();
  }

  protected onVehicle(id: string): void {
    if (id === this.vehicleId()) return;
    this.car.set(id);
    this.category.set('ALL');
    this.ask();
  }

  protected onCategory(category: Category): void {
    this.category.set(category);
    this.goTo(0);
  }

  protected onQuery(text: string): void {
    this.query.set(text.trim());
    this.goTo(0);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.category.set('ALL');
    if (this.vehicleId()) this.onVehicle('');
    else this.goTo(0);
  }

  protected goTo(page: number): void {
    this.page.set(page);
    this.url.save(
      {
        [MONTH_PARAM]: this.month.param(),
        [VEHICLE_QUERY_PARAM]: this.vehicleId(),
        categoria: this.category() === 'ALL' ? '' : this.category(),
      },
      page,
    );
  }

  /** Another month or another car: the numbers on screen are no longer of it. */
  private ask(): void {
    this.items.set(null);
    this.goTo(0);
    this.load(0);
  }

  protected load(page = this.page()): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.service
      .listMonth(this.month.value(), this.vehicleId() || undefined)
      .pipe(takeUntilDestroyed(this.life))
      .subscribe({
        next: (items) => {
          this.items.set(items);
          this.loading.set(false);
          // The last row of the last page was deleted, or the link is old.
          this.page.set(Math.min(page, this.totalPages() - 1));
        },
        error: (err: unknown) => {
          this.apiErrors.claim(err);
          this.items.set(null);
          this.loading.set(false);
          this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar os gastos.'));
        },
      });
  }

  protected carName(car: VehicleListItem): string {
    return [formatPlate(car.plate), formatVehicleLabel(car.brand, car.model)].filter(Boolean).join(', ');
  }
}
