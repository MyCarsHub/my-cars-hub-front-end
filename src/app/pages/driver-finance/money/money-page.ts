import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { RingLegendCard } from '../../../components/charts/ring-legend-card/ring-legend-card';
import { Button } from '../../../components/core/button/button';
import { DockStore, offerDockAction } from '../../../components/core/dock/dock.store';
import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { FilterChipGroup } from '../../../components/filter-chip-group/filter-chip-group';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { DataListState } from '../../../components/lists/data-list/data-list-state';
import { ListKpiCards } from '../../../components/lists/list-kpis/list-kpis';
import {
  ListFilterLabel,
  ListFilterSelect,
  ListPeriod,
  ListSummary,
  ListToolbar,
} from '../../../components/lists/list-toolbar/list-toolbar';
import { RIDE_APP_LABEL, appLabel, brl, expenseLabel } from '../driver-finance.calc';
import { ownedErrors } from '../../../services/http-errors.context';
import { DriverFinanceSource } from '../driver-finance.source';
import type { DriverRentalContext, LedgerType } from '../driver-finance.types';
import { HistoryNotice } from '../history-notice';
import { LedgerEntrySheet } from '../ledger-entry-sheet';
import { ALL, LedgerPeriod } from './ledger-period';
import {
  MONEY_ORDERS,
  MONEY_PERIODS,
  type MoneyOrder,
  type MoneyPeriod,
  appBars,
  bestApp,
  costBars,
  costKpis,
  costSplit,
  earningKpis,
  efficiencyRows,
  groupsOf,
  odometerIn,
  rentRow,
} from './money.model';
import { MoneyBars } from './money-bars';
import { MoneyNav, type MoneyScreen } from './money-nav';
import { MoneyRecords } from './money-records';
import { unbrokenMoney } from '../../../utils/unbroken-money';

interface MoneyCopy {
  readonly screen: MoneyScreen;
  readonly title: string;
  readonly lead: string;
  readonly search: string;
  readonly group: string;
  readonly summary: string;
  readonly empty: string;
  readonly first: string;
  readonly failed: string;
}

const COPY: Record<LedgerType, MoneyCopy> = {
  INCOME: {
    screen: 'ganhos',
    title: 'Ganhos',
    lead: 'O que você recebeu das corridas.',
    search: 'App ou dia',
    group: 'App',
    summary: 'Resumo dos ganhos',
    empty: 'Você ainda não lançou nenhum ganho.',
    first: 'Lançar primeiro ganho',
    failed: 'Não foi possível carregar seus ganhos.',
  },
  EXPENSE: {
    screen: 'custos',
    title: 'Custos',
    lead: 'O que você gastou para rodar.',
    search: 'Categoria ou dia',
    group: 'Categoria',
    summary: 'Resumo dos custos',
    empty: 'Você ainda não lançou nenhum custo.',
    first: 'Lançar primeiro custo',
    failed: 'Não foi possível carregar seus custos.',
  },
};

/** Ganhos (`INCOME`) and Custos (`EXPENSE`) in the new look: one page, two contents. */
@Component({
  selector: 'app-money-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    DataListState,
    DefaultPageLayout,
    FilterChipGroup,
    HistoryNotice,
    Icon,
    KvList,
    LedgerEntrySheet,
    ListChevron,
    ListFilterLabel,
    ListFilterSelect,
    ListGroup,
    ListKpiCards,
    ListPeriod,
    ListRow,
    ListSummary,
    ListToolbar,
    AlertBanner,
    MoneyBars,
    MoneyNav,
    MoneyRecords,
    RingLegendCard,
    RouterLink,
  ],
  host: { class: 'block' },
  templateUrl: './money-page.html',
})
export class MoneyPage {
  readonly type = input.required<LedgerType>();

  private readonly source = inject(DriverFinanceSource);
  protected readonly dock = inject(DockStore);
  protected readonly ledger = new LedgerPeriod(this.type);
  protected readonly sheet = viewChild.required(LedgerEntrySheet);

  protected readonly periods = MONEY_PERIODS;
  protected readonly orders = MONEY_ORDERS;
  protected readonly noun = ['lançamento', 'lançamentos'] as const;

  protected readonly copy = computed(() => COPY[this.type()]);
  protected readonly ready = computed(() => this.ledger.state() === 'ready');
  /** Optional: without it the page only loses the line of the rent. */
  private readonly rental = signal<DriverRentalContext | null>(null);

  /** The names with entries in the period first, then the usual ones without any. */
  protected readonly options = computed(() => {
    const income = this.type() === 'INCOME';
    const labelOf = (value: string) => {
      if (!income) return expenseLabel(value);
      return value in RIDE_APP_LABEL
        ? RIDE_APP_LABEL[value as keyof typeof RIDE_APP_LABEL]
        : appLabel(null);
    };
    return [
      { value: ALL, label: income ? 'Todos' : 'Todas' },
      ...groupsOf(this.type(), this.ledger.items()).map((value) => ({
        value,
        label: labelOf(value),
      })),
    ];
  });
  protected readonly tabs = computed(() =>
    this.ledger.tabs([{ value: ALL, label: 'Todos' }, ...this.options().slice(1)]),
  );

  protected readonly kpis = computed(() => {
    const { over } = this.ledger.words();
    const dash = this.ledger.dash();
    const items = this.ledger.items();
    return this.type() === 'INCOME'
      ? earningKpis(dash, this.ledger.period(), items.length, over)
      : costKpis(dash, this.ledger.period(), items, this.ledger.today(), over);
  });

  protected readonly bars = computed(() => {
    const dash = this.ledger.dash();
    if (!dash) return null;
    const { over } = this.ledger.words();
    return this.type() === 'INCOME'
      ? {
          heading: 'Quanto cada app rendeu',
          subtitle: over,
          rows: appBars(dash),
          note: bestApp(dash),
        }
      : {
          heading: 'Para onde foi o dinheiro',
          subtitle: unbrokenMoney(
            `${brl(dash.totals.expenseCents)} ${over[0].toLowerCase()}${over.slice(1)}`,
          ),
          rows: costBars(dash),
          note: null,
        };
  });
  protected readonly split = computed(() => {
    const dash = this.ledger.dash();
    return dash && this.type() === 'EXPENSE' ? costSplit(dash) : null;
  });
  protected readonly rates = computed(() => {
    const dash = this.ledger.dash();
    return dash && this.type() === 'INCOME' ? efficiencyRows(dash) : null;
  });
  protected readonly rent = computed(() => rentRow(this.rental(), this.ledger.today()));
  /** The server's; without its numbers, the newest one on the list. */
  protected readonly lastOdometer = computed(() => {
    const dash = this.ledger.dash();
    return dash ? dash.expenseStats.lastOdometerKm : odometerIn(this.ledger.items());
  });

  constructor() {
    offerDockAction(
      'Lançar',
      () => this.ready(),
      () => this.add(),
    );
    // The next charge of the rent, again when the day turns over. Without an answer, the row says
    // what it knows: a charge of yesterday is past due, not "hoje".
    effect((onCleanup) => {
      this.ledger.today();
      if (this.type() !== 'INCOME') return;
      const read = untracked(() =>
        this.source
          .context(ownedErrors())
          .subscribe({ next: (c) => this.rental.set(c.rental), error: () => undefined }),
      );
      onCleanup(() => read.unsubscribe());
    });
  }

  protected add(): void {
    this.sheet().openCreate(this.type());
  }

  protected setPeriod(value: string): void {
    this.ledger.setPeriod(value as MoneyPeriod);
  }

  protected setOrder(value: string): void {
    this.ledger.setOrder(value as MoneyOrder);
  }
}
