import type { AccessStatus } from '../../types/billing-access.types';
import type {
  BillingCycle,
  BillingSummary,
  PartnerPlanInfo,
  PlanResponse,
  ReferralDiscount,
} from '../../types/billing.types';

/**
 * Programa de parceiros na Assinatura (08/12/2026). Puro, para os specs lerem as mesmas frases.
 *
 * O servidor manda o plano parceiro no resumo e/ou na decisão de acesso, e o desconto de indicação
 * no resumo e/ou nas linhas de `/plans`: a tela aceita qualquer um dos dois lugares, o primeiro que
 * vier preenchido.
 */

/** O plano parceiro desta empresa, ou nulo. */
export function partnerPlanOf(
  summary: BillingSummary | null | undefined,
  access: AccessStatus | null | undefined,
): PartnerPlanInfo | null {
  return summary?.partner ?? access?.partner ?? null;
}

/** " · 15 veículos" (vazio quando o plano não tem teto). */
export function partnerLimitSuffix(partner: PartnerPlanInfo): string {
  return partner.vehicleLimit === null ? '' : ` · ${partner.vehicleLimit} veículos`;
}

/** O desconto de indicação que vale, ou nulo (percentual fora de 1 a 99 não conta). */
export function referralDiscountOf(
  summary: BillingSummary | null | undefined,
  plans: readonly PlanResponse[],
): ReferralDiscount | null {
  const found = summary?.referralDiscount ?? plans.find((p) => p.referralDiscount)?.referralDiscount ?? null;
  if (!found) return null;
  const pct = Number(found.percent);
  return Number.isFinite(pct) && pct > 0 && pct < 100 ? found : null;
}

/**
 * O desconto entra neste preço? Só no MENSAL (decisão do dono, 08/12), só em plano pago, e nunca em
 * "sob consulta".
 */
export function referralApplies(
  discount: ReferralDiscount | null,
  cycle: BillingCycle,
  price: number | null,
  contact: boolean,
): discount is ReferralDiscount {
  return discount !== null && cycle === 'MONTHLY' && !contact && price !== null && price > 0;
}

/** Preço do 1º mês com o desconto, arredondado ao centavo (79,90 com 30% = 55,93). */
export function discountedPrice(price: number, percent: number): number {
  return Math.round(price * (100 - percent)) / 100;
}

/** "30% de desconto no 1º mês — indicação FKM Veiculos". */
export function referralNote(discount: ReferralDiscount): string {
  return `${formatPercent(discount.percent)}% de desconto no 1º mês — indicação ${discount.partnerName}`;
}

/** "30% de desconto no 1º mês" (a manchete do cartão pintado). */
export function referralHeadline(discount: ReferralDiscount): string {
  return `${formatPercent(discount.percent)}% de desconto no 1º mês`;
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value);
}
