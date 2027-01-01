import type { ChargeDue, ChargesDue, ChargesDueGroup } from '../types/charges-due.types';

/** The words and the counts of the charges by due date, the same in the bell, the list and the panel. */

const DAY_MS = 86_400_000;
const utcDay = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);

/** Whole days from `today` to the due date; negative = already due. */
export function daysUntil(dueDate: string, today: string): number {
  return Math.round((utcDay(dueDate) - utcDay(today)) / DAY_MS);
}

const days = (n: number): string => (n === 1 ? '1 dia' : `${n} dias`);

/** "Vence hoje", "Vence em 2 dias", "Venceu há 3 dias"; one that was not generated is never late. */
export function dueNote(charge: Pick<ChargeDue, 'status' | 'dueDate'>, today: string): string {
  if (charge.status === 'FAILED') return 'Não foi gerada';
  if (!charge.dueDate) return 'Em atraso';
  const left = daysUntil(charge.dueDate, today);
  if (left < 0) return `Venceu há ${days(-left)}`;
  if (left === 0) return 'Vence hoje';
  return left === 1 ? 'Vence amanhã' : `Vence em ${days(left)}`;
}

const whole = (group: ChargesDueGroup): boolean => group.items.length >= group.count;

/** How many rentals the group has: two charges of one rental are one. Charges, if some were not read. */
export function rentalsIn(group: ChargesDueGroup): number {
  return whole(group) ? new Set(group.items.map((c) => c.rentalId)).size : group.count;
}

/**
 * Who is really late. The server also puts in `overdue` what was not generated and is not due yet:
 * those leave the count and the amount, and are counted apart (the same rule of the morning e-mail).
 */
export function lateOnly(due: ChargesDue): {
  readonly group: ChargesDueGroup;
  readonly notGenerated: number;
} {
  const { count, amountCents, items } = due.overdue;
  const early = items.filter((c) => c.status === 'FAILED' && !!c.dueDate && c.dueDate >= due.today);
  return {
    notGenerated: early.length,
    group: {
      count: count - early.length,
      amountCents: amountCents - early.reduce((sum, c) => sum + c.owedCents, 0),
      items: items.filter((c) => !early.includes(c)),
    },
  };
}

/** "3 aluguéis", "Nenhum aluguel", "2 aluguéis, 1 cobrança não foi gerada". */
export function dueCountText(group: ChargesDueGroup, notGenerated = 0): string {
  const n = rentalsIn(group);
  const [one, many] = whole(group) ? ['aluguel', 'aluguéis'] : ['cobrança', 'cobranças'];
  const apart =
    notGenerated === 1 ? '1 cobrança não foi gerada' : `${notGenerated} cobranças não foram geradas`;
  if (n === 0) return notGenerated > 0 ? apart : 'Nenhum aluguel';
  const some = `${n} ${n === 1 ? one : many}`;
  return notGenerated > 0 ? `${some}, ${apart}` : some;
}
