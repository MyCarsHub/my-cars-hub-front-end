import type { DriverDashboardData, DriverEfficiency } from './driver-finance.types';
import { type Raw, cents, int, obj, opt } from './driver-finance.wire';

/**
 * The profit of the day and of the period, with the cost of his own car out of it. The server sends
 * the car and the result after it in fields of their own, and they are shown as sent. A server that
 * does not send them has the car only for today (`breakEven`): there the day is told from it, and a
 * longer period stays without the car and says so (`carLeftOut`). Once every server sends the
 * fields, `dayFromBreakEven` and `periodWithoutCar` can go.
 */

type Profit = Pick<DriverDashboardData, 'breakdown' | 'efficiency' | 'previousEfficiency'> & {
  today: { carCents: number; profitCents: number };
};

/** The car and what is left after it; both or nothing, so the number and its words always agree. */
function afterCar(raw: Raw, resultKey: string): { carCents: number; resultCents: number } | null {
  const carCents = opt(raw['carCents']);
  const resultCents = opt(raw[resultKey]);
  return carCents === null || resultCents === null ? null : { carCents, resultCents };
}

export function toProfit(r: Raw, from: string, to: string): Profit {
  const day = obj(r['today']);
  const b = obj(r['breakdown']);
  const sentDay = afterCar(day, 'profitAfterCarCents');
  const today = sentDay
    ? { carCents: sentDay.carCents, profitCents: sentDay.resultCents }
    : dayFromBreakEven(day, r['breakEven']);
  const sent = afterCar(b, 'leftAfterCarCents');
  if (!sent) {
    return { today, ...periodWithoutCar(r, today.carCents, onlyDay(day['date'], from, to)) };
  }
  const before = obj(r['previousEfficiency']);
  return {
    today,
    efficiency: toEfficiency(r['efficiency'], 'profitPerKmAfterCarCents'),
    previousEfficiency: r['previousEfficiency']
      ? toEfficiency(r['previousEfficiency'], 'profitPerKmAfterCarCents')
      : null,
    breakdown: {
      ...parts(b),
      carCents: sent.carCents,
      carLeftOut: false,
      carInPrevious: before['profitPerKmCents'] !== before['profitPerKmAfterCarCents'],
      leftCents: sent.resultCents,
    },
  };
}

const parts = (b: Raw) => ({
  incomeCents: cents(b['incomeCents']),
  expenseCents: cents(b['expenseCents']),
  rentAccruedCents: cents(b['rentAccruedCents']),
});

function toEfficiency(raw: unknown, profitKey: string): DriverEfficiency {
  const r = obj(raw);
  return {
    rides: int(r['rides']),
    hours: int(r['hours']),
    km: int(r['km']),
    avgPerRideCents: opt(r['avgPerRideCents']),
    perHourCents: opt(r['perHourCents']),
    perKmCents: opt(r['perKmCents']),
    profitPerKmCents: opt(r[profitKey]),
  };
}

function dayFromBreakEven(day: Raw, breakEven: unknown): Profit['today'] {
  const b = obj(breakEven);
  const carCents = int(b['carCents']);
  if (carCents <= 0) return { carCents: 0, profitCents: cents(day['profitCents']) };
  return {
    carCents,
    profitCents: cents(b['earnedCents']) - cents(b['costsCents']) - cents(b['rentCents']) - carCents,
  };
}

/** No entry is of a day to come: a period that starts today has only today in it. */
const onlyDay = (today: unknown, from: string, to: string): boolean =>
  typeof today === 'string' && !!today && from === today && to >= today;

function periodWithoutCar(r: Raw, carCents: number, isToday: boolean): Omit<Profit, 'today'> {
  const b = obj(r['breakdown']);
  const car = isToday ? carCents : 0;
  const leftCents = cents(b['leftCents']) - car;
  const efficiency = toEfficiency(r['efficiency'], 'profitPerKmCents');
  if (car && efficiency.km > 0) efficiency.profitPerKmCents = Math.round(leftCents / efficiency.km);
  return {
    efficiency,
    previousEfficiency: r['previousEfficiency']
      ? toEfficiency(r['previousEfficiency'], 'profitPerKmCents')
      : null,
    breakdown: { ...parts(b), carCents: car, carLeftOut: carCents > 0 && !isToday, leftCents },
  };
}
