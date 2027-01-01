import { brlFromCents } from '../../utils/fine-display';

/**
 * How the rental detail writes money, dates and times, in one place: the page and the cards that
 * left it (identity, values, KPIs, history, charges) read the same functions.
 */
export const formatCurrency = brlFromCents;

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('pt-BR');
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Noon sharp is the hour nobody informed: a settlement registered by date only. */
export const isDateOnlyPayment = (iso: string): boolean => /T12:00(:00(\.0+)?)?$/.test(iso);

/**
 * N8 — "Pago em": a baixa por data (manual, recebida por fora e o dia do pagamento do Asaas) é
 * gravada ao meio-dia, uma hora que ninguém informou. Meio-dia exato mostra só a data.
 */
export function formatPaidAt(iso: string | null | undefined): string {
  if (!iso) return '—';
  return isDateOnlyPayment(iso) ? formatDate(iso.slice(0, 10)) : formatDateTime(iso);
}

/** "07/10/2026, às 08:40": the sentence of the new look for a moment. */
export function momentLabel(iso: string | null | undefined): string {
  return formatDateTime(iso).replace(', ', ', às ');
}
