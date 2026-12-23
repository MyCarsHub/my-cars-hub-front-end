import { parsePtBrMoneyCents } from './ptbr-number';

/** Valida valor e dia do Pix ao marcar ou editar um repasse. Vazio = válido. */
export function markPayoutErrors(
  amount: string,
  paidOn: string,
  today: string,
  periodStart: string | null = null,
): { amount?: string; paidOn?: string } {
  const errors: { amount?: string; paidOn?: string } = {};
  const parsed = parsePtBrMoneyCents(amount);
  if (!amount.trim()) errors.amount = 'Informe o valor repassado.';
  else if (parsed.scaled === null) errors.amount = 'Valor inválido. Use o formato 1.250,00.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) errors.paidOn = 'Informe o dia do Pix.';
  else if (paidOn > today) errors.paidOn = 'O dia do repasse não pode ser no futuro.';
  else if (periodStart && paidOn < periodStart) {
    errors.paidOn = 'O dia do repasse não pode ser antes do início do período.';
  }
  return errors;
}
