import type { DriverCharge } from '../../../types/driver-charges.types';
import type { RentalBillingFrequency, RentalStatus } from '../../../types/rental.types';
import { paidDayOf } from '../../../utils/driver-charges';
import {
  type ChargeList,
  type ChargeRow,
  type Hero,
  type Term,
  dayMonth,
  plural,
} from './driver-rental-view';

/** The new look separates with commas; the texts of today are born with a middle dot. */
export function withCommas(text: string): string {
  return text.replaceAll(' · ', ', ');
}

const UNIT: Record<RentalBillingFrequency, { one: string; many: string; heading: string }> = {
  DAILY: { one: 'dia pago', many: 'dias pagos', heading: 'Dias' },
  WEEKLY: { one: 'semana paga', many: 'semanas pagas', heading: 'Semanas' },
  MONTHLY: { one: 'mês pago', many: 'meses pagos', heading: 'Meses' },
};

export interface PaidPeriods {
  readonly text: string;
  readonly percent: number;
}

/**
 * "11 de 14 semanas pagas": a COUNT of the periods the server sent, never money. A period split in
 * instalments counts once, and only when no part of it is open.
 */
export function paidPeriods(
  charges: readonly DriverCharge[],
  frequency: RentalBillingFrequency,
): PaidPeriods | null {
  const periods = new Map<number, boolean>();
  for (const c of charges) {
    if (c.kind !== 'RENTAL_PERIOD' || c.periodIndex === null || c.periodIndex === undefined)
      continue;
    // Renegotiated: it moved into an agreement, so this period is not owed any more.
    if (c.status === 'CANCELED' || c.status === 'REFUNDED' || c.status === 'RENEGOTIATED') continue;
    periods.set(c.periodIndex, (periods.get(c.periodIndex) ?? true) && c.status === 'PAID');
  }
  const total = periods.size;
  if (!total) return null;
  const paid = [...periods.values()].filter(Boolean).length;
  const words = UNIT[frequency];
  return {
    text: `${paid} de ${total} ${total === 1 ? words.one : words.many}`,
    percent: Math.round((paid / total) * 100),
  };
}

/** "Semana 12 do aluguel" for the next period; every other case keeps its own label. */
export function heroLabel(hero: Hero, status: RentalStatus, title: string): string {
  const period = /^(\S+ \d+)(?:, \d+ dias? de \d+)? · Aluguel/.exec(title);
  return hero.tone === 'next' && status === 'ACTIVE' && period
    ? `${period[1]} do aluguel`
    : hero.label;
}

export interface ChargeLine {
  readonly row: ChargeRow;
  readonly title: string;
  readonly sub: string;
  readonly chip: string;
}

export interface ChargeGroup {
  readonly key: 'overdue' | 'schedule';
  readonly heading: string;
  readonly lines: readonly ChargeLine[];
}

/** How many the group shows before "Ver todas". What is late is always all there. */
const SHORT_OPEN = 3;
const SHORT_PAID = 2;

function line(row: ChargeRow): ChargeLine {
  const paid = paidDayOf(row.charge.paidAt);
  const due = row.charge.dueDate;
  const sub =
    row.charge.status === 'PAID' && paid
      ? `Paga em ${dayMonth(paid)}${due && due !== paid ? `, venceu em ${dayMonth(due)}` : ''}`
      : withCommas(row.sub).replace(/(\d\d\/\d\d)\/\d{4}/g, '$1');
  return {
    row,
    sub,
    chip: row.charge.status === 'PAID' ? 'Paga' : row.chipLabel,
    title: withCommas(row.title.replace(/ · Aluguel (diário|semanal|mensal)/, '')),
  };
}

export function chargeGroups(
  list: ChargeList,
  frequency: RentalBillingFrequency | null,
  all: boolean,
): readonly ChargeGroup[] {
  const open = list.rows.slice(0, list.openCount);
  const overdue = open.filter((r) => r.overdue);
  const waiting = open.filter((r) => !r.overdue);
  const closed = list.rows.slice(list.openCount);
  const paid = closed.slice(0, list.paidCount);
  const schedule = all
    ? [...waiting, ...closed]
    : [...waiting.slice(0, SHORT_OPEN), ...paid.slice(0, SHORT_PAID)];
  const onlyPeriods = schedule.every((r) => r.charge.kind === 'RENTAL_PERIOD');
  const groups: ChargeGroup[] = [
    { key: 'overdue', heading: 'Atrasado', lines: overdue.map(line) },
    {
      key: 'schedule',
      heading: frequency && onlyPeriods ? UNIT[frequency].heading : 'Cobranças',
      lines: schedule.map(line),
    },
  ];
  return groups.filter((g) => g.lines.length > 0);
}

/** Anything the short list left out? */
export function hasHiddenCharges(list: ChargeList): boolean {
  const shown = chargeGroups(list, null, false).reduce((n, g) => n + g.lines.length, 0);
  return shown < list.rows.length;
}

const ALL_PERIODS: Record<RentalBillingFrequency, (n: number) => string> = {
  DAILY: (n) => `Ver os ${n} dias`,
  WEEKLY: (n) => `Ver as ${n} semanas`,
  MONTHLY: (n) => `Ver os ${n} meses`,
};

/**
 * "Ver as 14 semanas e a caução" when that is exactly what there is: each period once and at most one
 * caução. Anything else on the list (a fine, a period in instalments) and it counts the charges.
 */
export function allChargesLabel(list: ChargeList, frequency: RentalBillingFrequency | null): string {
  const charges = list.rows.map((r) => r.charge);
  const periods = charges.filter((c) => c.kind === 'RENTAL_PERIOD');
  const each = new Set(periods.map((c) => c.periodIndex).filter((i) => i !== null && i !== undefined));
  const caucao = charges.filter((c) => c.kind === 'CAUCAO').length;
  const plain =
    each.size > 1 &&
    each.size === periods.length &&
    caucao <= 1 &&
    periods.length + caucao === charges.length;
  if (!frequency || !plain) return `Ver todas as ${charges.length} cobranças`;
  return ALL_PERIODS[frequency](each.size) + (caucao ? ' e a caução' : '');
}

export function chargeCountText(list: ChargeList): string {
  // `paidCount` also has what was given back; that is not a paid charge.
  const paid = list.rows.filter((r) => r.charge.status === 'PAID').length;
  return `${plural(paid, 'paga', 'pagas')}, ${list.openCount} em aberto`;
}

/** The words of the drawing. A label that is not here keeps today's. */
const TERM_LABEL: Readonly<Record<string, string>> = {
  'Valor diário': 'Valor do dia',
  'Valor semanal': 'Valor da semana',
  'Valor mensal': 'Valor do mês',
  'Atraso no pagamento': 'Se atrasar',
};

export function nextTerms(terms: readonly Term[]): readonly Term[] {
  return terms.map((t) => {
    const value = withCommas(t.value).replace(' + ', ' e ');
    return {
      ...t,
      label: TERM_LABEL[t.label] ?? t.label,
      value: t.label === 'Caução' ? value.toLowerCase().replace('r$', 'R$') : value,
    };
  });
}
