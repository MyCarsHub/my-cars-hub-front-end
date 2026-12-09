import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import { formatBrl } from '../../../pipes/brl.pipe';
import type { PlanResponse } from '../../../types/billing.types';
import { planTierOf } from '../../../utils/plan-features';
import type { PlanTier } from '../../../utils/plan-limits';
import { formatDayMonth, formatFullDate, parseServerTime } from '../../../utils/server-time';
import type { AdminPartner, ReferredCompany } from '../../../types/admin-partner.types';

/**
 * Textos do programa de parceiros (canvas "Parceiros (08/12)"). Tudo puro, para as telas e os specs
 * lerem a mesma frase.
 */

/** Domínio mostrado no link (o servidor manda o link absoluto; a tela mostra sem protocolo). */
export const PARTNER_LINK_HOST = 'mycarshub.app.br';

/** O código do link: 3 a 20 de `A-Z0-9_-`, o mesmo CHECK do servidor (V181). */
export const PARTNER_CODE_MIN = 3;
export const PARTNER_CODE_MAX = 20;

/** Palavras genéricas que não entram no código sugerido ("FKM Veiculos" vira FKM). */
const GENERIC_WORDS = new Set([
  'VEICULOS',
  'VEICULO',
  'LOCADORA',
  'LOCADORAS',
  'LOCACOES',
  'LOCACAO',
  'ALUGUEL',
  'ALUGUEIS',
  'LTDA',
  'EIRELI',
  'ME',
  'MEI',
  'SA',
  'DE',
  'DA',
  'DO',
  'DOS',
  'DAS',
  'E',
]);

function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
}

/** Só o que o código aceita: letras sem acento, números, `_` e `-`, em maiúsculas. */
export function normalizePartnerCode(raw: string): string {
  return fold(raw ?? '').replace(/[^A-Z0-9_-]/g, '').slice(0, PARTNER_CODE_MAX);
}

/** Código sugerido a partir do nome: "FKM Veiculos" -> FKM, "Mais Midia" -> MAISMIDIA. */
export function suggestPartnerCode(name: string): string {
  const words = fold(name ?? '')
    .split(/[^A-Z0-9]+/)
    .filter((w) => w.length > 0);
  const kept = words.filter((w) => !GENERIC_WORDS.has(w));
  return normalizePartnerCode((kept.length > 0 ? kept : words).join(''));
}

export function partnerCodeError(code: string): string | null {
  if (!code) return 'Informe o código do link.';
  if (!/^[A-Z0-9_-]+$/.test(code)) return 'Só letras, números, _ e -.';
  if (code.length < PARTNER_CODE_MIN) return `Pelo menos ${PARTNER_CODE_MIN} letras ou números.`;
  return null;
}

/** "mycarshub.app.br/?ref=FKM": o link como a tela mostra. */
export function partnerLinkLabel(link: string): string {
  return (link ?? '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
}

/** O link que um código vai gerar, para a dica do campo. */
export function previewLinkLabel(code: string): string {
  return `${PARTNER_LINK_HOST}/?ref=${code || '…'}`;
}

/**
 * A mensagem que o admin manda ao parceiro pelo WhatsApp: o link e o que ele dá a quem entra.
 * O link segue o resto do texto sem pontuação colada, para o WhatsApp não engolir o caractere.
 */
export function partnerShareMessage(partner: Pick<AdminPartner, 'companyName' | 'link'>): string {
  return (
    `Olá, ${partner.companyName}! Este é o seu link de parceiro MyCarsHub. ` +
    `Quem cadastrar a locadora por ele ganha 30% de desconto no 1º mês do plano mensal: ${partner.link}`
  );
}

/** `https://wa.me/?text=` + a mensagem: abre o WhatsApp para escolher o contato (como o convite). */
export function partnerWhatsAppUrl(partner: Pick<AdminPartner, 'companyName' | 'link'>): string {
  return `https://wa.me/?text=${encodeURIComponent(partnerShareMessage(partner))}`;
}

/** Data do servidor (`yyyy-MM-dd` ou instante UTC) como "10/11/2026". */
export function partnerDay(raw: string | null | undefined): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw ?? '');
  if (day) return `${day[3]}/${day[2]}/${day[1]}`;
  return formatFullDate(parseServerTime(raw));
}

/** Data do servidor como "18/12". */
export function partnerDayMonth(raw: string | null | undefined): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw ?? '');
  if (day) return `${day[3]}/${day[2]}`;
  return formatDayMonth(parseServerTime(raw));
}

/** "R$ 160,86" com espaço comum (vai igual para a tela e para o CSV). */
export function partnerBrl(cents: number | null | undefined): string {
  return formatBrl(cents ?? 0).replace(/\u00a0/g, ' ');
}

/** "Parceiro desde 10/11/2026". */
export function sinceLine(partner: Pick<AdminPartner, 'since'>): string {
  return `Parceiro desde ${partnerDay(partner.since)}`;
}

/**
 * Parceria agendada (ainda paga no cartão): "Começa em 18/12: a cobrança no cartão para em 18/12."
 * Nulo quando o plano parceiro já vale.
 */
export function pendingStartLine(partner: Pick<AdminPartner, 'pendingStartAt'>): string | null {
  if (!partner.pendingStartAt) return null;
  const day = partnerDayMonth(partner.pendingStartAt);
  return `Começa em ${day}: a cobrança no cartão para em ${day}.`;
}

/** Dias que um parceiro removido tem para assinar (decisão do dono, 08/12). */
export const REMOVED_GRACE_DAYS = 7;

/** Parceiro removido: "Removido em 08/12 — 7 dias para assinar". Nulo enquanto ativo. */
export function removedLine(partner: Pick<AdminPartner, 'active' | 'removedAt'>): string | null {
  if (partner.active && !partner.removedAt) return null;
  const when = partner.removedAt ? ` em ${partnerDayMonth(partner.removedAt)}` : '';
  return `Removido${when} — ${REMOVED_GRACE_DAYS} dias para assinar`;
}

/** O parceiro ainda vale (as ações de parceiro só fazem sentido aqui). */
export function isActivePartner(partner: Pick<AdminPartner, 'active' | 'removedAt'>): boolean {
  return partner.active && !partner.removedAt;
}

export interface ReferredChip {
  label: string;
  tone: StatusChipTone;
}

const REFERRED_CHIPS: Record<string, ReferredChip> = {
  TRIALING: { label: 'Teste', tone: 'blue' },
  ACTIVE: { label: 'Pagando', tone: 'green' },
  PAST_DUE: { label: 'Atrasada', tone: 'amber' },
  EXPIRED: { label: 'Bloqueada', tone: 'red' },
  CANCELED: { label: 'Cancelada', tone: 'neutral' },
  PARTNER: { label: 'Parceiro', tone: 'orange' },
};

const NO_SUBSCRIPTION: ReferredChip = { label: 'Sem assinatura', tone: 'neutral' };

/**
 * Chip da locadora indicada (cor só no chip). Sem assinatura (nulo) = "Sem assinatura"; status
 * desconhecido = chip neutro com o código.
 */
export function referredChip(status: ReferredCompany['status']): ReferredChip {
  if (!status) return NO_SUBSCRIPTION;
  return REFERRED_CHIPS[status] ?? { label: String(status), tone: 'neutral' };
}

/** Uma opção de plano da folha: Starter, Pro e Scale, com o teto de veículos. */
export interface PartnerPlanOption {
  code: string;
  name: string;
  tier: PlanTier;
  vehicleLimit: number | null;
  /** "Até 15 veículos". */
  hint: string;
}

const PARTNER_TIERS: readonly PlanTier[] = ['STARTER', 'PRO', 'SCALE'];
/** O nome como a tela escreve (o catálogo guarda "PRO"). */
const TIER_LABEL: Partial<Record<PlanTier, string>> = { STARTER: 'Starter', PRO: 'Pro', SCALE: 'Scale' };
const PLAN_GATEWAY = 'stripe';

/**
 * Planos que o admin pode dar a um parceiro: uma linha por plano pago (a mensal da Stripe, como a
 * Assinatura lê o catálogo), na ordem Starter, Pro, Scale. O teste e o Enterprise (sob consulta)
 * ficam de fora.
 */
export function partnerPlanOptions(plans: readonly PlanResponse[]): PartnerPlanOption[] {
  const out: PartnerPlanOption[] = [];
  for (const tier of PARTNER_TIERS) {
    const row = plans.find(
      (p) =>
        p.period === 'MONTHLY' &&
        p.gateway === PLAN_GATEWAY &&
        p.contactOnly !== true &&
        planTierOf(p.name) === tier,
    );
    if (!row) continue;
    out.push({
      code: row.code,
      name: TIER_LABEL[tier] ?? row.name,
      tier,
      vehicleLimit: row.vehicleLimit,
      hint: row.vehicleLimit === null ? 'Veículos sem limite' : `Até ${row.vehicleLimit} veículos`,
    });
  }
  return out;
}

/** A opção que corresponde ao plano atual do parceiro (pelo código, senão pelo nome do plano). */
export function currentPlanOption(
  options: readonly PartnerPlanOption[],
  partner: Pick<AdminPartner, 'planCode' | 'planName'>,
): PartnerPlanOption | null {
  return (
    options.find((o) => o.code === partner.planCode) ??
    options.find((o) => o.tier === planTierOf(partner.planName)) ??
    null
  );
}

/** "O limite passa de 15 para 25 veículos agora." */
export function limitChangeLine(from: number | null, to: number | null): string | null {
  if (from === null || to === null || from === to) return null;
  return `O limite passa de ${from} para ${to} veículos agora.`;
}

/** Segunda linha da empresa achada na busca: "Em teste · Pro". */
export function candidateLine(c: {
  subscriptionStatus: string | null;
  planName: string | null;
  documentMasked: string | null;
}): string {
  const status: Record<string, string> = {
    TRIALING: 'Em teste',
    ACTIVE: 'Pagante ativo',
    PAST_DUE: 'Atrasada',
    EXPIRED: 'Teste vencido',
    CANCELED: 'Cancelada',
    PARTNER: 'Já é parceira',
  };
  const parts = [
    c.subscriptionStatus ? (status[c.subscriptionStatus] ?? c.subscriptionStatus) : null,
    c.planName,
    c.documentMasked,
  ].filter((p): p is string => !!p);
  return parts.join(' · ');
}

/** A empresa paga no cartão hoje: virar parceira só vale no fim do período pago. */
export function paysByCard(c: { subscriptionStatus: string | null }): boolean {
  return c.subscriptionStatus === 'ACTIVE' || c.subscriptionStatus === 'PAST_DUE';
}
