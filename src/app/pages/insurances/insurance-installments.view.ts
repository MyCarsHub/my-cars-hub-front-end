import type { InsuranceInstallment } from '../../types/insurance.types';

/**
 * Valor efetivamente pago de uma parcela. `paidAmountCents` pode vir nulo numa parcela paga sem
 * valor informado: aí vale o valor dela, na linha e no total.
 */
export function paidAmountOf(row: InsuranceInstallment): number {
  return row.paidAmountCents ?? row.amountCents;
}

/** Parcela quitada com valor diferente do devido: precisa saltar aos olhos. */
export function paidAmountDiverges(row: InsuranceInstallment): boolean {
  return row.paid && paidAmountOf(row) !== row.amountCents;
}

export function installmentChip(
  row: InsuranceInstallment,
  today: string,
): { label: string; chip: string } {
  if (row.paid) return { label: 'Paga', chip: 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' };
  if (row.dueDate < today) return { label: 'Atrasada', chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300' };
  return { label: 'Prevista', chip: 'bg-chip-neutral text-fg-soft' };
}
