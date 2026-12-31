import type {
  CalendarEvent,
  CalendarTotals,
} from '../../../components/financial-calendar/financial-calendar';
import type { RingSlice } from '../../../components/charts/ring-legend-card/ring-legend-card';
import type { KpiCardVariant, KpiDelta } from '../../../components/kpi-card/kpi-card';
import type { IconName } from '../../../components/core/icon/icon-set';
import {
  DASHBOARD_PRESETS,
  type DashboardPreset,
  WEEKDAY_LONG,
  appLabel,
  brl,
  brl0,
  ddmm,
  decimal,
  integer,
  plural,
} from '../driver-finance.calc';
import { unbrokenMoney } from '../../../utils/unbroken-money';
import type { weekModel } from '../driver-dashboard.model';
import type {
  DriverCalendarData,
  DriverDashboardData,
  DriverFinanceContext,
  DriverGoalsState,
  LedgerItem,
  LoadState,
} from '../driver-finance.types';
import type { DayBar } from './day-bars';

/** Everything the home draws. The page owns the reads; this look only shows and asks. */
export interface DriverHomeView {
  readonly state: LoadState;
  readonly today: string;
  readonly dash: DriverDashboardData;
  readonly context: DriverFinanceContext;
  readonly recent: readonly LedgerItem[];
  readonly preset: DashboardPreset;
  readonly customFrom: string;
  readonly customTo: string;
  readonly periodError: boolean;
  readonly calendar: DriverCalendarData | null;
  /** First day of the month asked for: the answer on screen may still be of another one. */
  readonly calendarMonth: string;
  readonly calendarError: boolean;
  readonly selectedDay: string | null;
}

const PRESET_ORDER: readonly DashboardPreset[] = [
  'today',
  '7d',
  'monthCurrent',
  '30d',
  '90d',
  'monthPast',
  'year',
  'custom',
];

export const HOME_PRESETS = PRESET_ORDER.map((value) => ({
  value,
  label: DASHBOARD_PRESETS.find((p) => p.key === value)?.label ?? '',
}));

/**
 * The two painted cards of today. `left` is what is still missing for the goal of the day, the same
 * reading the Metas page has: the server sends the goal and what came in, both in cents.
 */
export function homeHero(today: DriverDashboardData['today'], goals: DriverGoalsState | null) {
  const keep = (cents: number) => unbrokenMoney(brl(cents));
  const parts = [
    { label: 'Ganhou', value: keep(today.incomeCents) },
    { label: 'Gastou', value: keep(today.expenseCents) },
  ];
  if (today.rentAccruedCents > 0) {
    parts.push({ label: 'Do aluguel', value: keep(today.rentAccruedCents) });
  }
  if (today.carCents) parts.push({ label: 'Do carro', value: keep(today.carCents) });
  const goal = goals?.goal ? goals.today : null;
  return {
    parts,
    profit: !Number.isFinite(today.profitCents)
      ? 'Sem o resultado de hoje.'
      : today.profitCents >= 0
        ? `Sobraram ${keep(today.profitCents)}.`
        : `Hoje está em ${keep(today.profitCents)}.`,
    goal:
      !goal || !Number.isFinite(goal.goalCents - goal.incomeCents)
        ? null
        : goal.reached
          ? { lead: '', strong: 'Meta do dia batida' }
          : {
              lead: 'Faltam',
              strong: `${keep(Math.max(0, goal.goalCents - goal.incomeCents))} para a meta`,
            },
    goalText: goal
      ? unbrokenMoney(`${goal.percent}% da meta de ${brl0(goal.goalCents)}`)
      : 'Você ainda não definiu uma meta.',
    stats: [
      { value: integer(today.rides), label: 'corridas' },
      { value: `${integer(today.km)} km`, label: 'rodados' },
      { value: `${decimal(today.hours)} h`, label: 'online' },
      {
        value: today.avgPerRideCents !== null ? keep(today.avgPerRideCents) : '—',
        label: 'por corrida',
      },
    ],
  };
}

/** The height of today's chart without the room of its labels; `weekModel` answers in pixels. */
const CHART = 102;
const CHART_BASE = 18;

export function homeWeek(week: ReturnType<typeof weekModel>) {
  const bars: DayBar[] = week.days.map((d) => ({
    key: d.date,
    label: d.label.toLowerCase(),
    value: d.value,
    pct: d.future ? 0 : (d.height / CHART) * 100,
    tone: d.tone === 'hit' ? 'hit' : 'base',
    aria: d.aria,
    current: d.isToday,
    disabled: d.future,
  }));
  return {
    bars,
    goalPct: week.goalBottom === null ? null : ((week.goalBottom - CHART_BASE) / CHART) * 100,
    goalLabel: unbrokenMoney(week.goalLabel),
    text: unbrokenMoney(week.text),
    range: week.range.replace(' – ', ' a '),
  };
}

export interface HomeTile {
  readonly label: string;
  readonly icon: IconName;
  readonly variant: KpiCardVariant;
  readonly value: number | null;
  readonly hint: string;
  readonly delta: KpiDelta | null;
}

function delta(current: number | null, previous: number | null): KpiDelta | null {
  if (!current || !previous) return { text: 'Sem período anterior', tone: 'neutral' };
  const pct = Math.round((current / previous - 1) * 100);
  if (pct === 0) return { text: 'Igual ao anterior', tone: 'neutral' };
  return pct > 0
    ? { text: `${pct}% acima`, tone: 'good' }
    : { text: `${Math.abs(pct)}% abaixo`, tone: 'bad' };
}

/** Said wherever a result does not have the own car's cost in it. */
export const NO_CAR_COST = 'Sem contar o custo do carro';

/** What was already taken out of the profit. */
export function profitHint(b: DriverDashboardData['breakdown']): string {
  if (b.carLeftOut) return NO_CAR_COST;
  if (!b.carCents) return 'Depois de despesas e aluguel';
  return b.rentAccruedCents > 0 ? 'Depois de despesas, aluguel e carro' : 'Depois de despesas e do carro';
}

/**
 * Does the profit per km have a percentage against the period before? Not with the own car in either:
 * it counts from the day it was added, and the answer does not say on how many days it did, so the
 * same work could read as a fall. Not after a loss either: a percentage of a negative says the opposite.
 */
export function profitCompares({ breakdown: b, previousEfficiency }: DriverDashboardData): boolean {
  if (b.carCents || b.carInPrevious) return false;
  return (previousEfficiency?.profitPerKmCents ?? 0) >= 0;
}

export function homeTiles(dash: DriverDashboardData): HomeTile[] {
  const { efficiency: now, previousEfficiency: before, breakdown } = dash;
  return [
    {
      label: 'Por corrida',
      icon: 'key',
      variant: 'blue',
      value: now.avgPerRideCents,
      hint: 'Quanto cada corrida rende em média',
      delta: delta(now.avgPerRideCents, before?.avgPerRideCents ?? null),
    },
    {
      label: 'Por hora',
      icon: 'clock',
      variant: 'white',
      value: now.perHourCents,
      hint: 'Só as horas online',
      delta: delta(now.perHourCents, before?.perHourCents ?? null),
    },
    {
      label: 'Por km',
      icon: 'gauge',
      variant: 'white',
      value: now.perKmCents,
      hint: 'Antes das despesas',
      delta: delta(now.perKmCents, before?.perKmCents ?? null),
    },
    {
      label: 'Lucro/km',
      icon: 'trend',
      variant: 'light',
      value: now.profitPerKmCents,
      hint: profitHint(breakdown),
      delta: profitCompares(dash)
        ? delta(now.profitPerKmCents, before?.profitPerKmCents ?? null)
        : null,
    },
  ];
}

/** The `breakdown` of the period. With a loss there is no "what is left" to draw: the text says it. */
export function homeSplit({ breakdown: b }: DriverDashboardData): RingSlice[] {
  const slices: RingSlice[] = [];
  if (b.leftCents >= 0) {
    slices.push({
      label: 'Sobrou para você',
      value: b.leftCents,
      color: 'var(--color-success-500)',
    });
  }
  if (b.rentAccruedCents > 0) {
    slices.push({ label: 'Aluguel', value: b.rentAccruedCents, color: 'var(--color-primary-500)' });
  }
  if (b.carCents) {
    slices.push({ label: 'Carro', value: b.carCents, color: 'var(--color-amber-500)' });
  }
  if (Number.isFinite(b.expenseCents)) {
    slices.push({ label: 'Despesas', value: b.expenseCents, color: 'var(--color-brand-blue)' });
  }
  return slices;
}

export function homeSplitText({ breakdown: b }: DriverDashboardData): string {
  const parts = [
    `De ${brl(b.incomeCents)} ganhos no período`,
    b.leftCents < 0 ? `Saiu mais do que entrou: ${brl(b.leftCents)}` : '',
    b.carLeftOut ? NO_CAR_COST : '',
  ].filter(Boolean);
  return unbrokenMoney(parts.length > 1 ? `${parts.join('. ')}.` : parts[0]);
}

/** The line of "Seus melhores dias" before it opens. */
export function bestDayLine({ weekdays }: DriverDashboardData): string {
  const best = weekdays.days.find((d) => d.isoDay === weekdays.bestIsoDay);
  if (!best?.avgIncomeCents) return 'Ainda sem dias suficientes';
  return unbrokenMoney(`${WEEKDAY_LONG[best.isoDay % 7]}, ${brl(best.avgIncomeCents)} em média`);
}

/** The line of "Média em cada app" before it opens. */
export function bestAppLine({ incomeByApp }: DriverDashboardData): string {
  const [best] = incomeByApp
    .filter((a) => a.app && a.avgPerRideCents !== null && a.rides > 0)
    .sort((x, y) => (y.avgPerRideCents ?? 0) - (x.avgPerRideCents ?? 0));
  if (!best) return 'Ainda sem corridas neste período';
  return unbrokenMoney(
    `${appLabel(best.app)} paga mais: ${brl(best.avgPerRideCents ?? 0)} por corrida`,
  );
}

/** The month the server answered for, as the shared calendar reads it. */
export function homeCalendar(cal: DriverCalendarData | null, month: string) {
  const own = cal && cal.month.slice(0, 7) === month.slice(0, 7) ? cal : null;
  const events: CalendarEvent[] = (own?.days ?? []).flatMap((d) => {
    const out = d.outflowCents + d.dueCents;
    return [
      ...(d.incomeCents
        ? [{ date: d.date, direction: 'IN' as const, amountCents: d.incomeCents }]
        : []),
      ...(out ? [{ date: d.date, direction: 'OUT' as const, amountCents: out }] : []),
    ];
  });
  const totals: CalendarTotals | null = own && {
    inCents: own.totals.incomeCents,
    outCents: own.totals.outflowCents + own.totals.dueCents,
    balanceCents: own.totals.balanceCents,
  };
  return {
    events,
    totals,
    // A total the server did not send is a dash there, never zero.
    pending: !totals || !Object.values(totals).every(Number.isFinite),
    truncated: own?.truncated ?? false,
    due: own?.totals.dueCents 
      ? unbrokenMoney(`${brl(own.totals.dueCents)} ainda a vencer neste mês.`)
      : '',
  };
}

/** The CNH alerts. The next charge has its own card, with the days left. */
export function licenseAlert(expiry: string | null, days: number | null) {
  if (!expiry || days === null || days > 30) return null;
  return days < 0
    ? { variant: 'error' as const, text: `CNH vencida desde ${ddmm(expiry)}.` }
    : {
        variant: 'warning' as const,
        text:
          days === 0
            ? 'Sua CNH vence hoje.'
            : `Sua CNH vence em ${plural(days, 'dia', 'dias')}, em ${ddmm(expiry)}.`,
      };
}
