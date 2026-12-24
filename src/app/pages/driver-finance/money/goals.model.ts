import { unbrokenMoney } from '../../../utils/unbroken-money';
import { brl, ddmm } from '../driver-finance.calc';
import type { DriverGoalsState, GoalProgress } from '../driver-finance.types';
import type { DayBar } from '../home/day-bars';

/** Metas in the new look. The goal and what came in are the server's, both in cents. */

const money = (cents: number): string => unbrokenMoney(brl(cents));
const left = (p: GoalProgress): number => Math.max(0, p.goalCents - p.incomeCents);

export function goalHero(goals: DriverGoalsState | null) {
  const today = goals?.today;
  if (!today) return { label: 'Hoje', value: money(Number.NaN), text: '', percent: null };
  if (!goals.goal) {
    return {
      label: 'Hoje',
      value: money(today.incomeCents),
      text: 'Defina uma meta e veja aqui quanto falta.',
      percent: null,
    };
  }
  if (today.reached) {
    return {
      label: 'Meta do dia batida',
      value: money(today.incomeCents),
      text: `A meta era ${money(today.goalCents)}.`,
      percent: today.percent,
    };
  }
  return {
    label: 'Falta hoje',
    value: money(left(today)),
    text: `Você já fez ${money(today.incomeCents)} de ${money(today.goalCents)}.`,
    percent: today.percent,
  };
}

export function goalCards(goals: DriverGoalsState | null) {
  const set = !!goals?.goal;
  const card = (key: 'week' | 'month', label: string, p: GoalProgress | undefined) => ({
    key,
    label,
    value: money(p?.incomeCents ?? Number.NaN),
    goal: set && p ? money(p.goalCents) : '',
    pct: set && p ? Math.min(100, p.percent) : 0,
    status:
      !set || !p
        ? 'Sem meta definida.'
        : p.reached
          ? `Meta batida, ${p.percent}% da meta`
          : `${p.percent}% da meta, faltam ${money(left(p))}`,
  });
  return [card('week', 'Esta semana', goals?.week), card('month', 'Este mês', goals?.month)];
}

/** The closed weeks and the one running, oldest first, each as a share of the best one. */
export function goalWeekBars(goals: DriverGoalsState | null) {
  const closed = goals?.lastWeeks ?? [];
  const all = goals ? [...closed, goals.week] : [];
  const top = Math.max(0, ...all.map((w) => w.incomeCents).filter(Number.isFinite));
  const bars: DayBar[] = all.map((w, i) => {
    const now = i === closed.length;
    return {
      key: w.from,
      label: now ? 'Agora' : ddmm(w.from),
      value: '',
      pct: top > 0 && Number.isFinite(w.incomeCents) ? (w.incomeCents / top) * 100 : 0,
      tone: 'hit',
      aria: `${now ? 'Esta semana' : `Semana de ${ddmm(w.from)}`}: ${money(w.incomeCents)}`,
      current: now,
    };
  });
  return {
    title: `Suas ${bars.length} últimas semanas`,
    goal: goals?.goal ? money(goals.week.goalCents) : '',
    // Without any week closed there is nothing to compare.
    bars: closed.length ? bars : [],
  };
}

/** The closed weeks, newest first (the server sends oldest first). */
export function goalWeeks(goals: DriverGoalsState | null) {
  const set = !!goals?.goal;
  return [...(goals?.lastWeeks ?? [])].reverse().map((w) => ({
    range: `${ddmm(w.from)} a ${ddmm(w.to)}`,
    text: set ? `${money(w.incomeCents)} de ${money(w.goalCents)}` : money(w.incomeCents),
    chip: !set ? '' : w.reached ? 'Meta batida' : `${w.percent}% da meta`,
    hit: set && w.reached,
  }));
}
