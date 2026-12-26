import { type Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, forkJoin, map, of, switchMap } from 'rxjs';

import { tabsWithCounts } from '../../../components/lists/list-tabs';
import { ownedErrors } from '../../../services/http-errors.context';
import { injectStillHere } from '../../../services/still-here';
import { presetRange } from '../driver-finance.calc';
import { DriverFinanceClock } from '../driver-finance.clock';
import { DriverFinanceSource } from '../driver-finance.source';
import type {
  DriverDashboardData,
  LedgerItem,
  LedgerType,
  LoadState,
} from '../driver-finance.types';
import {
  type MoneyOrder,
  type MoneyPeriod,
  groupOf,
  inOrder,
  matches,
  periodWords,
  usualGroups,
} from './money.model';

const PAGE_SIZE = 8;
export const ALL = 'ALL';

/**
 * One period of the driver's ledger, for Ganhos and for Custos in the new look: the entries, the
 * server's numbers of the same period, and what the toolbar narrows. The search, the tabs, the
 * order and the pages work on the entries already read; no amount is added up here.
 *
 * Create it in a field of a component (it injects). A new period, a new day, a save or the end of
 * the page drops the answers of the reads before.
 */
export class LedgerPeriod {
  private readonly source = inject(DriverFinanceSource);
  private readonly since = injectStillHere();
  readonly today = inject(DriverFinanceClock).today;

  readonly period = signal<MoneyPeriod>('monthCurrent');
  readonly query = signal('');
  readonly tab = signal<string>(ALL);
  readonly order = signal<MoneyOrder>('NEW');
  private readonly asked = signal(0);

  readonly state = signal<LoadState>('loading');
  readonly items = signal<readonly LedgerItem[]>([]);
  /** `null` = the numbers did not come: the list stays, the cards show a dash. */
  readonly dash = signal<DriverDashboardData | null>(null);
  /** At least one entry at any date; without it this is the first use. */
  readonly hasAny = signal(true);

  /** The entries on screen are from before the last write: the read after it failed. */
  readonly stale = signal(false);

  readonly loading = computed(() => this.state() === 'loading');
  /** Older entries that he does not see are entries too: with them, it is not the first use. */
  readonly firstUse = computed(
    () =>
      this.state() === 'ready' && !this.hasAny() && !this.stale() && !this.dash()?.history?.hasOlder,
  );
  private readonly range = computed(() =>
    presetRange(this.period(), this.today(), { from: '', to: '' }),
  );
  readonly words = computed(() => periodWords(this.period(), this.range().from));

  readonly filtered = computed(() => this.query().trim() !== '' || this.tab() !== ALL);
  private readonly found = computed(() =>
    inOrder(
      this.items().filter(
        (i) =>
          (this.tab() === ALL || groupOf(i) === this.tab()) &&
          matches(i, this.query(), this.today()),
      ),
      this.order(),
    ),
  );
  readonly total = computed(() => this.found().length);
  readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  /** A delete can empty the last page. */
  readonly page = computed(() => Math.min(this.asked(), this.pages() - 1));
  readonly rows = computed(() =>
    this.found().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE),
  );

  private readonly requests = new Subject<void>();

  constructor(private readonly type: Signal<LedgerType>) {
    this.requests
      .pipe(
        switchMap(() => {
          const here = this.since();
          return this.read().pipe(map((answer) => (here() ? answer : undefined)));
        }),
        takeUntilDestroyed(),
      )
      .subscribe((answer) => {
        if (answer === undefined) return;
        if (!answer) {
          // Reading again in place: what is on screen stays, and the page says it is from before.
          if (this.state() === 'ready') this.stale.set(true);
          else this.state.set('error');
          return;
        }
        this.stale.set(false);
        this.items.set(answer.items);
        this.dash.set(answer.dash);
        this.hasAny.set(answer.any);
        this.dropMissingTab();
        this.state.set('ready');
      });
    // First read, and again when the period or "hoje" changes.
    effect(() => {
      this.range();
      untracked(() => this.load());
    });
  }

  load(): void {
    this.state.set('loading');
    this.stale.set(false);
    this.requests.next();
  }

  /** After a save or a delete: the numbers of the server again, without going back to a skeleton. */
  refresh(): void {
    this.requests.next();
  }

  /** The tabs with how many entries each has; without them while a search narrows the list. */
  tabs(options: readonly { readonly value: string; readonly label: string }[]) {
    const items = this.items();
    const count = (value: string) =>
      value === ALL ? items.length : items.filter((i) => groupOf(i) === value).length;
    return tabsWithCounts(options, count, this.state() === 'ready' && !this.query().trim());
  }

  /** A tab that exists only because an entry carries it goes away with the last one. */
  private dropMissingTab(): void {
    const tab = this.tab();
    if (tab === ALL || usualGroups(this.type()).includes(tab)) return;
    if (!this.items().some((i) => groupOf(i) === tab)) this.setTab(ALL);
  }

  setPeriod(period: MoneyPeriod): void {
    this.period.set(period);
    this.asked.set(0);
  }

  search(text: string): void {
    this.query.set(text);
    this.asked.set(0);
  }

  setTab(tab: string): void {
    this.tab.set(tab);
    this.asked.set(0);
  }

  setOrder(order: MoneyOrder): void {
    this.order.set(order);
    this.asked.set(0);
  }

  setPage(page: number): void {
    this.asked.set(page);
  }

  clear(): void {
    this.query.set('');
    this.setTab(ALL);
  }

  private read() {
    const { from, to } = this.range();
    // The page says every failure itself: a toast on top would cover "Lançar".
    const context = ownedErrors();
    return forkJoin({
      items: this.source.list({ from, to, type: this.type() }, context),
      dash: this.source.dashboard(from, to, context).pipe(catchError(() => of(null))),
    }).pipe(
      switchMap(({ items, dash }) =>
        items.length
          ? of({ items, dash, any: true })
          : this.source.hasAny(this.type(), context).pipe(map((any) => ({ items, dash, any }))),
      ),
      catchError(() => of(null)),
    );
  }
}
