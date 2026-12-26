import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { RingLegendCard } from '../../../components/charts/ring-legend-card/ring-legend-card';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { DateField } from '../../../components/core/date-field/date-field';
import { Icon } from '../../../components/core/icon/icon';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { LoadFailed } from '../../../components/core/load-failed/load-failed';
import { PageCard } from '../../../components/core/page-card/page-card';
import { PaintedCard } from '../../../components/core/painted-card/painted-card';
import { SummaryGrid } from '../../../components/core/summary-grid/summary-grid';
import { FilterChipGroup } from '../../../components/filter-chip-group/filter-chip-group';
import { FinancialCalendar } from '../../../components/financial-calendar/financial-calendar';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { PlatePipe } from '../../../pipes/plate.pipe';
import {
  type DashboardPreset,
  brl,
  ddmmyyyy,
  daysBetween,
  integer,
  longDate,
  mondayOf,
  plural,
} from '../driver-finance.calc';
import { unbrokenMoney } from '../../../utils/unbroken-money';
import { carModel, goalsModel, periodModel, weekModel } from '../driver-dashboard.model';
import { DRIVER_FINANCE_LINKS } from '../driver-finance.source';
import { HistoryNotice } from '../history-notice';
import { type DayBar, DayBars } from './day-bars';
import {
  type DriverHomeView,
  HOME_PRESETS,
  bestAppLine,
  bestDayLine,
  homeCalendar,
  homeHero,
  homeSplit,
  homeTiles,
  homeWeek,
  licenseAlert,
} from './driver-home.model';

type MoreSheet = 'days' | 'apps' | 'calendar';

/**
 * The driver's home in the new look: today's money first, then the week, the numbers of a period,
 * and to the side what he owes, his car, his goals and where the money goes.
 *
 * It reads nothing by itself: the page that holds it hands over one `view` and answers the outputs,
 * so the driver of a rental company and the independent one can share this drawing. What only the
 * rented driver has (the overdue notice and the rent) comes in by `[homeNotice]` and `[homeRent]`.
 */
@Component({
  selector: 'app-driver-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner,
    BottomSheet,
    DateField,
    DayBars,
    DefaultPageLayout,
    FilterChipGroup,
    FinancialCalendar,
    HistoryNotice,
    Icon,
    KpiCard,
    ListChevron,
    ListGroup,
    ListRow,
    LoadFailed,
    PageCard,
    PaintedCard,
    PlatePipe,
    RingLegendCard,
    RouterLink,
    SummaryGrid,
  ],
  host: { class: 'block' },
  templateUrl: './driver-home.html',
})
export class DriverHome {
  readonly view = input.required<DriverHomeView>();
  readonly description = input('Seu dia, sua semana e seu aluguel.');

  readonly launch = output<void>();
  readonly dayPick = output<string>();
  readonly presetChange = output<DashboardPreset>();
  readonly fromChange = output<string>();
  readonly toChange = output<string>();
  readonly retryAll = output<void>();
  readonly retryPeriod = output<void>();
  readonly retryCalendar = output<void>();
  /** `YYYY-MM` of the month the calendar shows. */
  readonly monthChange = output<string>();

  protected readonly links = inject(DRIVER_FINANCE_LINKS);
  protected readonly presets = HOME_PRESETS;
  protected readonly calendarLabels = { in: 'Ganhos', out: 'Saídas', balance: 'Saldo' };
  protected readonly more = signal<MoreSheet | null>(null);

  protected readonly greeting = computed(() => {
    const name = this.view().context.firstName;
    return name ? `Olá, ${name}` : 'Olá';
  });
  protected readonly todayLabel = computed(() => longDate(this.view().today));
  protected readonly hero = computed(() =>
    homeHero(this.view().dash.today, this.view().dash.goals),
  );
  protected readonly license = computed(() => {
    const expiry = this.view().context.licenseExpiry;
    return licenseAlert(expiry, expiry ? daysBetween(this.view().today, expiry) : null);
  });

  private readonly reading = computed(() => {
    const { recent, dash, context, today } = this.view();
    return { items: [...recent], goals: dash.goals, rental: context.rental, today };
  });
  protected readonly week = computed(() => homeWeek(weekModel(this.reading())));
  protected readonly car = computed(() => carModel(this.reading()));
  protected readonly rentalId = computed(() => this.view().context.rental?.rentalId ?? null);
  protected readonly goals = computed(() =>
    goalsModel(this.view().dash.goals)?.map((g) => ({ ...g, value: unbrokenMoney(g.value) })),
  );
  protected readonly rent = computed(() => unbrokenMoney(this.car()?.rent ?? ''));
  protected readonly insight = computed(() => unbrokenMoney(this.period().insight));

  protected readonly period = computed(() => periodModel(this.view().dash));
  protected readonly tiles = computed(() => homeTiles(this.view().dash));
  protected readonly split = computed(() => homeSplit(this.view().dash));
  protected readonly splitText = computed(() => {
    const { incomeCents, leftCents } = this.view().dash.breakdown;
    return unbrokenMoney(
      leftCents < 0
        ? `De ${brl(incomeCents)} ganhos no período. Saiu mais do que entrou: ${brl(leftCents)}.`
        : `De ${brl(incomeCents)} ganhos no período`,
    );
  });
  protected readonly range = computed(
    () => `${ddmmyyyy(this.view().dash.from)} a ${ddmmyyyy(this.view().dash.to)}`,
  );

  protected readonly weekLine = computed(() => {
    const { recent, today } = this.view();
    const monday = mondayOf(today);
    const own = recent.filter((i) => i.date >= monday && i.date <= today);
    const rides = own.reduce((sum, i) => sum + (i.type === 'INCOME' ? (i.rides ?? 0) : 0), 0);
    const km = this.car()?.km ?? `${integer(own.reduce((sum, i) => sum + (i.km ?? 0), 0))} km`;
    return `${km}, ${plural(rides, 'corrida', 'corridas')}`;
  });
  protected readonly bestDay = computed(() => bestDayLine(this.view().dash));
  protected readonly bestApp = computed(() => bestAppLine(this.view().dash));
  protected readonly dayBars = computed<DayBar[]>(() =>
    this.period().weekdays.map((d) => ({
      key: d.label,
      label: d.label.toLowerCase(),
      value: d.value,
      pct: (d.height / 90) * 100,
      tone: d.best ? 'hit' : 'quiet',
      aria: `${d.label}: ${d.value}`,
      current: d.best,
    })),
  );
  protected readonly apps = computed(() =>
    this.period().byApp.map((a) => ({
      ...a,
      value: unbrokenMoney(a.value),
      note: unbrokenMoney(a.note.replace(' · ', ', ')),
    })),
  );
  protected readonly calendar = computed(() =>
    homeCalendar(this.view().calendar, this.view().calendarMonth),
  );
  /** The month on the calendar is from before what he sees without the plan. */
  protected readonly hiddenMonth = computed(() => {
    const history = this.view().calendar?.history;
    const from = history?.visibleFrom;
    return from && this.view().calendarMonth < from ? history : null;
  });
  protected readonly describeDay = (date: string, day: number): string => {
    const own = this.view().calendar?.days.find((d) => d.date === date);
    const out = (own?.outflowCents ?? 0) + (own?.dueCents ?? 0);
    return (
      `Dia ${day}` +
      (own?.incomeCents ? `, ganhos ${brl(own.incomeCents)}` : '') +
      (out ? `, saídas ${brl(out)}` : '')
    );
  };

  /** The day opens over the page, not over the calendar. */
  protected openCalendarDay(date: string): void {
    this.more.set(null);
    this.dayPick.emit(date);
  }
}
