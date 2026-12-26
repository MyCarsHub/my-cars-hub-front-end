import { parseApiError } from '../../services/api-error';
import type { AccessStatus } from '../../types/billing-access.types';
import { formatDayMonth, parseServerTime } from '../../utils/server-time';
import type {
  BillingCycle,
  BillingSummary,
  PartnerPlanInfo,
  PlanResponse,
  ReferralDiscount,
} from '../../types/billing.types';
import { NOT_RENEWING } from './renewal-copy';

/**
 * Programa de parceiros na Assinatura (08/12/2026). Puro, para os specs lerem as mesmas frases.
 *
 * O servidor manda o plano parceiro no resumo e/ou na decisão de acesso, e o desconto de indicação
 * no resumo e/ou nas linhas de `/plans`: a tela aceita qualquer um dos dois lugares, o primeiro que
 * vier preenchido.
 */

/**
 * A parceria que vale AGORA (a página vira a do parceiro), ou nulo.
 *
 * O resumo manda: `state: 'PARTNER'` com `partner`. Uma parceria só agendada (ainda no cartão) vem
 * com `state: 'ACTIVE'` e `partner.startsAt`, e NÃO troca a página. Sem resumo, vale a decisão de
 * acesso (`status: 'PARTNER'`), que só traz `partner` nesse status.
 */
export function partnerPlanOf(
  summary: BillingSummary | null | undefined,
  access: AccessStatus | null | undefined,
): PartnerPlanInfo | null {
  if (summary) return summary.state === 'PARTNER' ? (summary.partner ?? null) : null;
  return access?.status === 'PARTNER' ? (access.partner ?? null) : null;
}

/** Parceria agendada para o fim do período pago no cartão: o plano que vem e quando. */
export function scheduledPartnerOf(summary: BillingSummary | null | undefined): PartnerPlanInfo | null {
  const p = summary?.partner;
  return summary && summary.state !== 'PARTNER' && p?.startsAt ? p : null;
}

/** `yyyy-MM-dd…` ou instante do servidor como "18/12" (nulo sem data). */
export function partnerDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (day) return `${day[3]}/${day[2]}`;
  const parsed = parseServerTime(raw);
  return parsed ? formatDayMonth(parsed) : null;
}

/** Parceiro removido: "Sua parceria termina em 15/12 — escolha um plano". */
export function partnerEndsLine(partner: PartnerPlanInfo): string | null {
  const day = partnerDate(partner.endsAt);
  return day ? `Sua parceria termina em ${day} — escolha um plano` : null;
}

/** Parceria agendada: "Seu plano parceiro Pro começa em 18/12. Até lá, segue o que você já pagou." */
export function partnerStartsLine(partner: PartnerPlanInfo): string | null {
  const day = partnerDate(partner.startsAt);
  return day
    ? `Seu plano parceiro ${partner.planName} começa em ${day}. Até lá, segue o que você já pagou. ${NOT_RENEWING}`
    : null;
}

/** O que o servidor responde (409) a quem tenta mudar, pagar ou cancelar um plano de parceiro. */
export const PARTNER_PLAN_MANAGED = 'PARTNER_PLAN_MANAGED';
export const PARTNER_PLAN_MANAGED_MESSAGE =
  'Seu plano é de parceiro e é gerenciado pelo MyCarsHub. Para mudar de plano, fale com a gente.';

export function isPartnerPlanManaged(error: unknown): boolean {
  return parseApiError(error).code === PARTNER_PLAN_MANAGED;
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
