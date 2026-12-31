import { type ListKpi, type ListKpis } from '../../../components/lists/list-kpis/list-kpis';
import type { RingSlice } from '../../../components/charts/ring-legend-card/ring-legend-card';
import type { IconName } from '../../../components/core/icon/icon-set';
import type { KpiParts } from '../../../components/kpi-card/kpi-card';
import { unbrokenMoney } from '../../../utils/unbroken-money';
import { NO_CAR_COST, bestAppLine, homeSplit } from '../home/driver-home.model';
import {
  type DashboardPreset,
  EXPENSE_CATEGORIES,
  FOOD_CATEGORY,
  RIDE_APPS,
  WEEKDAY_LONG,
  appLabel,
  brl,
  daysBetween,
  ddmm,
  ddmmyyyy,
  decimal,
  expenseLabel,
  integer,
  monthLabel,
  newestFirst,
  plural,
  relativeDay,
  weekdayOf,
} from '../driver-finance.calc';
import type {
  DriverDashboardData,
  DriverRentalContext,
  GoalProgress,
  LedgerItem,
  LedgerType,
} from '../driver-finance.types';

/** Ganhos and Custos in the new look. Every amount here is the server's, as it was sent. */

export type MoneyPeriod = Extract<
  DashboardPreset,
  'today' | '7d' | '30d' | 'monthCurrent' | 'monthPast'
>;

export const MONEY_PERIODS: readonly { readonly value: MoneyPeriod; readonly label: string }[] = [
  { value: 'today', label: 'Hoje' },
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: 'monthCurrent', label: 'Mês atual' },
  { value: 'monthPast', label: 'Mês passado' },
];

export type MoneyOrder = 'NEW' | 'OLD' | 'HIGH' | 'LOW';
export const MONEY_ORDERS: readonly { readonly value: MoneyOrder; readonly label: string }[] = [
  { value: 'NEW', label: 'Mais recentes' },
  { value: 'OLD', label: 'Mais antigos' },
  { value: 'HIGH', label: 'Maior valor' },
  { value: 'LOW', label: 'Menor valor' },
];

/** How each period is said: over a number ("Em dezembro") and over a group ("No mês"). */
export function periodWords(period: MoneyPeriod, from: string): { over: string; group: string } {
  if (period === 'today') return { over: 'No dia', group: 'No dia' };
  if (period === '7d') return { over: 'Em 7 dias', group: 'Nos 7 dias' };
  if (period === '30d') return { over: 'Em 30 dias', group: 'Nos 30 dias' };
  return { over: `Em ${monthLabel(from).split(' ')[0].toLowerCase()}`, group: 'No mês' };
}

const NO_APP = 'NONE';

/** The tab an entry belongs to: the app of an earning, the category of a cost. */
export const groupOf = (item: LedgerItem): string =>
  item.type === 'INCOME' ? (item.app ?? NO_APP) : item.category;

/** The tabs always there, with or without entries; any other lives with the entries that carry it. */
export const usualGroups = (type: LedgerType): readonly string[] =>
  type === 'INCOME'
    ? RIDE_APPS.filter((app) => app !== 'OUTRO')
    : [...EXPENSE_CATEGORIES.filter((c) => c !== 'OTHER_EXPENSE'), FOOD_CATEGORY, 'OTHER_EXPENSE'];

/** The usual tabs and the others the entries carry, the ones with entries first. */
export function groupsOf(type: LedgerType, items: readonly LedgerItem[]): string[] {
  const used = new Set(items.map(groupOf));
  const all = [...new Set([...usualGroups(type), ...used])];
  return [...all.filter((g) => used.has(g)), ...all.filter((g) => !used.has(g))];
}

/** The odometer of the newest cost that carries one: what is known without the server's numbers. */
export const odometerIn = (items: readonly LedgerItem[]): number | undefined =>
  items.filter((i) => i.odometerKm !== null).sort(newestFirst)[0]?.odometerKm ?? undefined;

export const nameOf = (item: LedgerItem): string =>
  item.type === 'INCOME' ? appLabel(item.app) : expenseLabel(item.category);

const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** By name, by note or by day, written as the list writes it or as "19/12". */
export function matches(item: LedgerItem, query: string, today: string): boolean {
  const wanted = plain(query.trim());
  if (!wanted) return true;
  return [
    nameOf(item),
    item.notes ?? '',
    relativeDay(item.date, today),
    WEEKDAY_LONG[weekdayOf(item.date)],
    ddmmyyyy(item.date),
  ].some((text) => plain(text).includes(wanted));
}

export function inOrder(items: readonly LedgerItem[], order: MoneyOrder): LedgerItem[] {
  const sorted = [...items].sort(newestFirst);
  if (order === 'OLD') return sorted.reverse();
  if (order === 'NEW') return sorted;
  return sorted.sort((a, b) => (order === 'HIGH' ? b.amount - a.amount : a.amount - b.amount));
}

/** "14 corridas, 8 h, 150 km", or the note, or nothing. */
export function rideLine(item: LedgerItem): string | null {
  const parts = [
    item.rides ? plural(item.rides, 'corrida', 'corridas') : '',
    item.hours ? `${decimal(item.hours, 2)} h` : '',
    item.km ? `${integer(item.km)} km` : '',
  ].filter(Boolean);
  // A narrow phone breaks the line at a comma, never between a number and its unit.
  return parts.map((part) => part.replaceAll(' ', '\u00a0')).join(', ') || item.notes;
}

const known = (cents: number | null | undefined): number | null =>
  cents !== null && cents !== undefined && Number.isFinite(cents) ? cents : null;

const share = (goal: GoalProgress | null): KpiParts | null =>
  goal ? { done: Math.min(100, goal.percent), of: 100 } : null;

const money = (cents: number): string => unbrokenMoney(brl(cents));

/** "Faltam R$ 40,00": the goal and what came in, both sent by the server. */
export function missing(goal: GoalProgress): string {
  if (goal.reached) return 'Meta batida';
  const left = goal.goalCents - goal.incomeCents;
  return Number.isFinite(left) ? `Faltam ${money(Math.max(0, left))}` : '';
}

export function earningKpis(
  dash: DriverDashboardData | null,
  period: MoneyPeriod,
  entries: number,
  over: string,
): ListKpis {
  const goals = dash?.goals?.goal ? dash.goals : null;
  const month = period === 'monthCurrent' && goals ? goals.month : null;
  const e = dash?.efficiency;
  return [
    {
      key: 'today',
      label: 'Hoje',
      icon: 'wallet',
      format: 'brl-cents',
      value: known(dash?.today.incomeCents),
      parts: share(goals?.today ?? null),
      detail: goals ? missing(goals.today) : dash && 'Sem meta definida',
    },
    {
      key: 'period',
      label: over,
      icon: 'money',
      format: 'brl-cents',
      value: known(dash?.totals.incomeCents),
      parts: share(month),
      detail: !month
        ? plural(entries, 'lançamento', 'lançamentos')
        : month.reached
          ? 'Meta do mês batida'
          : `${month.percent}% da meta do mês`,
    },
    {
      key: 'rides',
      label: 'Corridas',
      icon: 'users',
      value: e?.rides ?? null,
      detail: known(e?.avgPerRideCents) !== null ? `${money(e!.avgPerRideCents!)} cada` : null,
    },
    {
      key: 'hour',
      label: 'Por hora',
      icon: 'clock',
      format: 'brl-cents',
      value: known(e?.perHourCents),
      detail: !e ? null : e.hours ? `${decimal(e.hours)} horas online` : 'Anote as horas para ver',
    },
  ];
}

/** What is already out of what was left. */
function takenOut(b: DriverDashboardData['breakdown']): string {
  if (b.carLeftOut) return NO_CAR_COST;
  const base = b.rentAccruedCents > 0 ? 'Já sem o aluguel' : 'Já sem os custos';
  return b.carCents ? `${base} e o carro` : base;
}

export function costKpis(
  dash: DriverDashboardData | null,
  period: MoneyPeriod,
  items: readonly LedgerItem[],
  today: string,
  over: string,
): ListKpis {
  const own = items.filter((i) => i.date === today);
  const names = [...new Set(own.map(nameOf))];
  const left = known(dash?.breakdown.leftCents);
  const inMonth = period === 'monthCurrent' || period === 'monthPast';
  const place = inMonth ? 'no mês' : 'no período';
  const span = dash?.expenseStats.odometerSpanKm;
  const result: ListKpi =
    left !== null && left < 0
      ? {
          key: 'left',
          label: `Resultado ${place}`,
          icon: 'trend',
          value: left,
          detail: dash?.breakdown.carLeftOut ? NO_CAR_COST : 'Saiu mais do que entrou',
        }
      : {
          key: 'left',
          label: `Sobrou ${place}`,
          icon: 'trend',
          value: left,
          detail: dash && takenOut(dash.breakdown),
        };
  return [
    {
      key: 'today',
      label: 'Hoje',
      icon: 'wallet',
      format: 'brl-cents',
      value: known(dash?.today.expenseCents),
      detail:
        names.length === 1
          ? names[0]
          : names.length
            ? plural(own.length, 'lançamento', 'lançamentos')
            : dash?.today.expenseCents === 0
              ? 'Nada gasto ainda'
              : null,
    },
    { ...result, format: 'brl-cents' },
    {
      key: 'period',
      label: over,
      icon: 'file',
      format: 'brl-cents',
      value: known(dash?.totals.expenseCents),
      detail: plural(items.length, 'lançamento', 'lançamentos'),
    },
    {
      key: 'km',
      label: 'Custo por km',
      icon: 'gauge',
      format: 'brl-cents',
      value: known(dash?.expenseStats.costPerKmCents),
      detail: !dash ? null : span ? `${integer(span)} km rodados` : 'Anote o km para ver',
    },
  ];
}

export interface MoneyBar {
  readonly label: string;
  readonly value: string;
  readonly pct: number;
}

function bars(rows: readonly { label: string; cents: number }[], total: number): MoneyBar[] {
  return rows
    .filter((r) => r.cents !== 0)
    .sort((a, b) => b.cents - a.cents)
    .map((r) => ({
      label: r.label,
      value: money(r.cents),
      pct: total > 0 && Number.isFinite(r.cents) ? Math.min(100, (r.cents / total) * 100) : 0,
    }));
}

export function appBars(dash: DriverDashboardData): MoneyBar[] {
  return bars(
    dash.incomeByApp.map((a) => ({
      label: a.rides
        ? `${appLabel(a.app)}, ${plural(a.rides, 'corrida', 'corridas')}`
        : appLabel(a.app),
      cents: a.totalCents,
    })),
    dash.totals.incomeCents,
  );
}

/** "A 99 paga mais: R$ 20,00 por corrida.", when there is more than one app to compare. */
export function bestApp(dash: DriverDashboardData): string | null {
  const paid = dash.incomeByApp.filter((a) => a.app && a.rides > 0 && a.avgPerRideCents !== null);
  const line = bestAppLine(dash);
  if (paid.length < 2 || !line) return null;
  return `${line.startsWith('Outro') ? '' : 'A '}${line}.`;
}

export function costBars(dash: DriverDashboardData): MoneyBar[] {
  return bars(
    dash.expenseByCategory.map((c) => ({ label: expenseLabel(c.category), cents: c.totalCents })),
    dash.totals.expenseCents,
  );
}

export function efficiencyRows(dash: DriverDashboardData): { label: string; value: string }[] {
  const e = dash.efficiency;
  const rate = (cents: number | null) => money(cents ?? Number.NaN);
  return [
    { label: 'Km rodados', value: `${integer(e.km)} km` },
    { label: 'Ganho por km', value: rate(e.perKmCents) },
    { label: 'Ganho por corrida', value: rate(e.avgPerRideCents) },
    { label: 'Horas online', value: `${decimal(e.hours)} h` },
  ];
}

/** The same parts as on the driver's home, with the names and colours drawn for Custos. */
const COST_SPLIT: Readonly<Record<string, Partial<RingSlice>>> = {
  Aluguel: { color: 'var(--color-amber-500)' },
  Carro: { color: 'var(--color-primary-500)' },
  Despesas: { label: 'Custos para rodar', color: 'var(--color-rose-500)' },
};

export function costSplit(
  dash: DriverDashboardData,
): { title: string; note: string; slices: RingSlice[] } | null {
  const { incomeCents, leftCents, carLeftOut } = dash.breakdown;
  if (!(incomeCents > 0)) return null;
  return {
    title: `De ${money(incomeCents)} que você ganhou`,
    note: [
      leftCents < 0 ? `Saiu mais do que entrou: ${money(leftCents)}.` : '',
      carLeftOut ? `${NO_CAR_COST}.` : '',
    ]
      .filter(Boolean)
      .join(' '),
    slices: homeSplit(dash).map((s) => ({ ...s, ...COST_SPLIT[s.label] })),
  };
}

/** The next charge of the rent. The independent driver has no rental, so he has no such row. */
export function rentRow(rental: DriverRentalContext | null, today: string) {
  if (!rental?.nextCharge || !rental.rentalId) return null;
  const { amount, dueDate } = rental.nextCharge;
  const days = daysBetween(today, dueDate);
  const when =
    days < -1
      ? `há ${-days} dias`
      : days === -1
        ? 'ontem'
        : days === 0
          ? 'hoje'
          : days === 1
            ? 'amanhã'
            : `em ${days} dias`;
  return {
    heading: rental.periodDays === 7 ? 'Aluguel da semana' : 'Aluguel',
    link: ['/alugueis', rental.rentalId],
    label: days < 0 ? 'Cobrança vencida' : 'Próxima cobrança',
    text: `${days < 0 ? 'Venceu' : 'Vence'} ${WEEKDAY_LONG[weekdayOf(dueDate)].split('-')[0].toLowerCase()}, ${ddmm(dueDate)}, ${when}`,
    value: money(amount),
  };
}

const COST_ICON: Record<string, IconName> = {
  FUEL: 'fuel',
  CAR_WASH: 'box',
  TOLL_PARKING: 'key',
  MAINTENANCE: 'wrench',
  PARKING: 'map-pin',
  FOOD: 'tag',
  FINE: 'fine',
  RENTAL_FEE: 'car',
};

export const iconOf = (item: LedgerItem): IconName =>
  item.type === 'INCOME' ? 'car' : (COST_ICON[item.category] ?? 'wallet');
