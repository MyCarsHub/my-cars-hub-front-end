import type { BillingSummary } from '../../../types/billing.types';
import { formatCents } from '../billing-format';

export interface StageCoupon {
  readonly name: string;
  readonly off: string;
  readonly title: string;
  readonly after: string;
}

/**
 * O cupom que a assinatura JÁ tem na próxima cobrança; nunca um que ela poderia usar, nem um já
 * gasto (o servidor manda o da última fatura). "Metade" só quando a cobrança inteira é a metade do
 * plano: com buscas na conta, o desconto é só no plano.
 */
export function couponOf(sum: BillingSummary | null): StageCoupon | null {
  const pays = sum?.whatYouPay;
  const detail = pays?.lines.find((l) => l.kind === 'DISCOUNT')?.discount;
  if (!sum || !pays || !detail || detail.monthsRemaining === 0) return null;
  const { percentOff, amountOffCents } = detail;
  let value: string;
  if (percentOff != null) value = `${String(percentOff).replace('.', ',')}%`;
  else if (amountOffCents != null) value = `${formatCents(amountOffCents)} de desconto`;
  else return null;
  const cents = Math.round((sum.plan?.price ?? 0) * 100);
  const half = cents > 0 && pays.totalCents != null && Math.abs(pays.totalCents * 2 - cents) <= 1;
  const per = sum.plan?.period === 'YEARLY' ? 'por ano' : 'por mês';
  return {
    name: detail.couponCode ?? 'Cupom',
    off: percentOff != null ? `${value} de desconto` : value,
    title: half ? 'Metade na próxima cobrança.' : `${value} no plano.`,
    after:
      detail.monthsRemaining === 1 && cents > 0 ? ` Depois, ${formatCents(cents)} ${per}.` : '',
  };
}
