import type { ChargeDue, ChargesDueGroup } from '../types/charges-due.types';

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

/** "3 aluguéis", "Nenhum aluguel", "2 aluguéis, 1 cobrança não foi gerada". */
export function dueCountText(group: ChargesDueGroup): string {
  const n = rentalsIn(group);
  if (n === 0) return 'Nenhum aluguel';
  if (!whole(group)) return `${n} cobranças`;
  const rentals = n === 1 ? '1 aluguel' : `${n} aluguéis`;
  const failed = group.items.filter((c) => c.status === 'FAILED').length;
  if (failed === 0) return rentals;
  return failed === 1
    ? `${rentals}, 1 cobrança não foi gerada`
    : `${rentals}, ${failed} cobranças não foram geradas`;
}
