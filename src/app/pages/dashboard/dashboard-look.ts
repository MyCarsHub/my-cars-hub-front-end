import type { RingSlice } from '../../components/charts/ring-legend-card/ring-legend-card';
import type { KpiDelta } from '../../components/kpi-card/kpi-card';

/**
 * Colours of the board in the new look (drawing of 22/12/2026), by the code the back-end sends:
 * blue = in progress, green = finished or free, amber = waiting, rose = lost. Tokens only. A code
 * that is not here falls to the neutral, like in today's look.
 */
const NEXT_COLORS: Readonly<Record<string, string>> = {
  ACTIVE: 'var(--color-brand-blue)',
  RESERVED: 'var(--color-amber-400)',
  COMPLETED: 'var(--color-success-500)',
  CANCELED: 'var(--color-rose-400)',

  RENTED: 'var(--color-brand-blue)',
  AVAILABLE: 'var(--color-success-500)',
  MAINTENANCE: 'var(--color-amber-400)',
  SINISTRO: 'var(--color-rose-400)',
};

/** "Para onde vai cada centavo": maintenance is a cost here, not a car that is waiting. */
const NEXT_COST_COLORS: Readonly<Record<string, string>> = {
  PROFIT: 'var(--color-success-500)',
  FINANCING: 'var(--color-primary-500)',
  MAINTENANCE: 'var(--color-brand-blue)',
  EXPENSES: 'var(--color-fg)',
  INSURANCE: 'var(--color-amber-400)',
  IPVA: 'var(--color-rose-400)',
};

const NEUTRAL = 'var(--color-neutral-500)';

export const nextStatusColor = (code: string): string => NEXT_COLORS[code] ?? NEUTRAL;
export const nextCostColor = (code: string): string => NEXT_COST_COLORS[code] ?? NEUTRAL;

/** Pure: the slice as the look that is on paints it. */
export const painted = (slice: RingSlice, nextColor: string | null): RingSlice =>
  nextColor === null ? slice : { ...slice, color: nextColor };

const oneDecimal = (n: number): string => n.toFixed(1).replace('.', ',');

/** Pure: cents as the drawing abbreviates them: `R$ 24,0 mil`, `R$ 1,2 mi`, `R$ 850`. */
export function shortMoney(cents: number): string {
  const reais = cents / 100;
  const abs = Math.abs(reais);
  const sign = reais < 0 ? '-' : '';
  if (abs >= 999_950) return `${sign}R$ ${oneDecimal(abs / 1_000_000)} mi`;
  if (abs >= 1_000) return `${sign}R$ ${oneDecimal(abs / 1_000)} mil`;
  return `${sign}R$ ${Math.round(abs)}`;
}

/** Pure: top of the money axis (cents) that leaves four round steps under it: 12.100 -> 16.000. */
export function moneyAxisTop(peakCents: number, floorCents: number): number {
  const step = Math.max(peakCents, floorCents) / 4;
  const unit = 10 ** Math.floor(Math.log10(step));
  const round = [1, 2, 2.5, 4, 5, 10].find((n) => n * unit >= step) ?? 10;
  return round * unit * 4;
}

const PLATE = /^[A-Z]{3}-?\d[A-Z\d]\d{2}$/i;

/** Pure: `ABC1D23 · Chevrolet Onix` -> `Chevrolet Onix`; the whole label when it is not that. */
export function withoutPlate(label: string): string {
  const parts = label.split(' · ');
  const name = parts.filter((p) => !PLATE.test(p.trim()));
  return name.length ? name.join(' · ') : label;
}

/** Pure: a mark of a money axis, in cents: `16 mil`, `2,5 mil`, `50`. */
export function moneyAxisMark(cents: number): string {
  const reais = cents / 100;
  if (reais < 1_000) return String(Math.round(reais));
  const mil = Math.round(reais / 100) / 10;
  return `${String(mil).replace('.', ',')} mil`;
}

export const MONTHS_SHORT = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez',
] as const;

/** Pure: the comparison chip of the new look: `+9%`, `−46%`, `novo`. */
export function nextDelta(
  label: string,
  direction: 'up' | 'down' | 'flat',
  text: string,
): KpiDelta {
  const pct = Number(label.replace('%', '').replace(',', '.'));
  const whole = Math.abs(pct) >= 1 ? String(Math.round(Math.abs(pct))) : label.replace(/[+\-%]/g, '');
  const sign = direction === 'up' ? '+' : direction === 'down' ? '−' : '';
  const tone = direction === 'up' ? 'good' : direction === 'down' ? 'bad' : 'neutral';
  return { chip: Number.isFinite(pct) ? `${sign}${whole}%` : label, text, tone };
}

/** Classes of the board and of each block in it; today's strings are the ones it always had. */
export interface BoardLook {
  readonly grid: string;
  readonly rings: string;
  readonly cash: string;
  readonly costs: string;
  readonly vehicles: string;
  readonly drivers: string;
  readonly offenders: string;
}

const RINGS_TODAY = 'md:col-span-2 md:grid-cols-2 xl:flex xl:flex-col xl:order-1';
const RINGS_NEXT = 'order-1 md:col-span-2 md:grid-cols-2';

/** Pure: without the cash card beside them, the rings take the whole row. */
export function boardLook(next: boolean, cashBeside: boolean): BoardLook {
  return next
    ? {
        grid: 'mb-4 lg:mb-6 lg:gap-y-6 md:grid-cols-2 lg:grid-cols-20',
        rings: `${RINGS_NEXT} ${cashBeside ? 'lg:col-span-8 lg:grid-cols-1' : 'lg:col-span-20'}`,
        cash: 'order-2 md:col-span-2 lg:col-span-12',
        costs: 'order-3 lg:col-span-10',
        vehicles: 'order-4 lg:col-span-10',
        drivers: 'order-5 lg:col-span-10',
        offenders: 'order-6 lg:col-span-10',
      }
    : {
        grid: 'mb-4 md:grid-cols-2 xl:grid-cols-[repeat(20,minmax(0,1fr))]',
        rings: `${RINGS_TODAY} ${cashBeside ? 'xl:col-span-8' : 'xl:col-span-20'}`,
        cash: 'md:col-span-2 xl:col-span-12 xl:order-2',
        costs: 'md:col-span-2 xl:col-span-5 xl:order-3',
        vehicles: 'xl:col-span-5 xl:order-4',
        drivers: 'xl:col-span-5 xl:order-5',
        offenders: 'md:col-span-2 xl:col-span-5 xl:order-6',
      };
}
