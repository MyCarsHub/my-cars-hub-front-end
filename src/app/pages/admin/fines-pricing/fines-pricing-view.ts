import { formatBrl } from '../../../pipes/brl.pipe';
import type {
  FineLookupPricing,
  FineLookupPricingChange,
  FineLookupPricingRequest,
  FineLookupPricingVersion,
  ProviderBalance,
} from '../../../types/admin-fines-pricing.types';
import { BUSINESS_TIME_ZONE } from '../../../utils/business-clock';
import { formatPtBrMoney, parsePtBrMoneyCents } from '../../../utils/ptbr-number';

/**
 * Regras puras da tela "Preço da busca de multas". Nenhuma conta de dinheiro: os campos são TEXTO
 * pt-BR (máscara do app) e viram centavos só pelo parser do app; somas e prévias vêm do servidor.
 */

export const brl = (cents: number | null | undefined): string => formatBrl(cents ?? null);

/**
 * A base que a pessoa edita: o preço agendado para o próximo mês quando existe, senão o em vigor.
 * É a mesma base que a prévia do servidor usa como "antes" (`unitCentsBefore`).
 */
export function editableBase(pricing: FineLookupPricing): FineLookupPricingVersion {
  return pricing.scheduled ?? pricing;
}

/** O que a pessoa digitou: texto, nunca número. */
export interface PricingDraft {
  readonly margin: string;
  readonly sources: readonly { readonly code: string; readonly text: string }[];
}

/** Uma linha de fonte pronta para o template. */
export interface SourceField {
  readonly code: string;
  readonly label: string;
  readonly hint: string | null;
  readonly text: string;
  readonly error: boolean;
}

export interface HistoryRow {
  readonly id: string;
  readonly title: string;
  readonly meta: string;
  readonly change: string;
}

/** Linha de apoio de cada fonte, como no canvas; fonte nova sem texto fica só com o nome. */
const SOURCE_HINT: Readonly<Record<string, string>> = {
  RENAINF: 'Multas de todo o país',
  ESTADUAL: 'Detran do estado da placa',
  RADAR: 'Só com RENAVAM',
};

const FREQUENCY_WORD: Readonly<Record<string, string>> = {
  DAILY: 'diária',
  WEEKLY: 'semanal',
  BIWEEKLY: 'quinzenal',
  MONTHLY: 'mensal',
};

export function draftFrom(pricing: FineLookupPricingVersion): PricingDraft {
  return {
    margin: formatPtBrMoney(pricing.marginCents),
    sources: pricing.sources.map((s) => ({ code: s.code, text: formatPtBrMoney(s.costCents) })),
  };
}

export function sourceFields(
  pricing: FineLookupPricingVersion,
  draft: PricingDraft,
): SourceField[] {
  return pricing.sources.map((s) => {
    const text = draft.sources.find((d) => d.code === s.code)?.text ?? '';
    return {
      code: s.code,
      label: s.label,
      hint: SOURCE_HINT[s.code] ?? null,
      text,
      error: parsePtBrMoneyCents(text).scaled === null,
    };
  });
}

/**
 * O corpo do PUT e da prévia, ou `null` quando algum campo não é um valor pt-BR válido. A fonte
 * mantém o `enabled` de hoje: a tela não liga nem desliga fonte.
 */
export function requestFrom(
  pricing: FineLookupPricingVersion,
  draft: PricingDraft,
): FineLookupPricingRequest | null {
  const margin = parsePtBrMoneyCents(draft.margin).scaled;
  if (margin === null) return null;
  const sources: FineLookupPricingRequest['sources'][number][] = [];
  for (const s of pricing.sources) {
    const cents = parsePtBrMoneyCents(draft.sources.find((d) => d.code === s.code)?.text).scaled;
    if (cents === null) return null;
    sources.push({ code: s.code, costCents: cents, enabled: s.enabled });
  }
  return { marginCents: margin, sources };
}

/** Algum valor difere do que está em vigor? Comparação, não conta. */
export function isChanged(
  pricing: FineLookupPricingVersion,
  request: FineLookupPricingRequest | null,
): boolean {
  if (request === null) return false;
  if (request.marginCents !== pricing.marginCents) return true;
  return request.sources.some(
    (r) => pricing.sources.find((s) => s.code === r.code)?.costCents !== r.costCents,
  );
}

/** As linhas "de → para" da folha de confirmação, só do que mudou. */
export function changeLines(
  pricing: FineLookupPricingVersion,
  request: FineLookupPricingRequest,
): { readonly label: string; readonly hint: string; readonly change: string }[] {
  const lines: { label: string; hint: string; change: string }[] = [];
  if (request.marginCents !== pricing.marginCents) {
    lines.push({
      label: 'Margem',
      hint: 'por consulta, por veículo',
      change: `${brl(pricing.marginCents)} → ${brl(request.marginCents)}`,
    });
  }
  for (const r of request.sources) {
    const before = pricing.sources.find((s) => s.code === r.code);
    if (before && before.costCents !== r.costCents) {
      lines.push({
        label: before.label,
        hint: 'custo por consulta',
        change: `${brl(before.costCents)} → ${brl(r.costCents)}`,
      });
    }
  }
  return lines;
}

/** `yyyy-MM-dd` → `dd/mm`, sem `Date` (dia civil, nenhum fuso entra). */
export function dayMonth(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return day && month ? `${day}/${month}` : isoDate;
}

const INSTANT = new Intl.DateTimeFormat('pt-BR', {
  timeZone: BUSINESS_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const DAY = new Intl.DateTimeFormat('pt-BR', {
  timeZone: BUSINESS_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
});

/** Instante ISO → `16/12, 14:02` no horário de Brasília. */
export function instantText(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : INSTANT.format(d);
}

/** Instante ISO → `03/10` no horário de Brasília. */
export function instantDay(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : DAY.format(d);
}

/** Termos de Uso: mudança de preço com 30 dias de aviso (o servidor escolhe a data e avisa). */
export const NOTICE_LINE = 'as locadoras serão avisadas com 30 dias';

/** `yyyy-MM-dd` → `dd/mm/aaaa`, sem `Date`: o aviso pode empurrar a data para o outro ano. */
export function dayMonthYear(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return year && month && day ? `${day}/${month}/${year}` : isoDate;
}

export function scheduledText(pricing: FineLookupPricing): string | null {
  const s = pricing.scheduled;
  return s
    ? `Agendado para ${dayMonthYear(s.effectiveFrom)}: ${brl(s.unitCents)} por consulta · ${NOTICE_LINE}`
    : null;
}

/** Aviso depois do salvar, com a data que o servidor devolveu no `PUT`. */
export function savedText(pricing: FineLookupPricing): string {
  const from = pricing.scheduled?.effectiveFrom;
  return from
    ? `Preços salvos. Valem a partir de ${dayMonthYear(from)}; ${NOTICE_LINE}.`
    : `Preços salvos; ${NOTICE_LINE}.`;
}

export function frequencyWord(code: string): string {
  return FREQUENCY_WORD[code] ?? code.toLowerCase();
}

function valueText(field: string, value: string | null): string {
  if (value === null || value === '') return '—';
  if (field.endsWith('.enabled')) return value === 'true' ? 'ligada' : 'desligada';
  const cents = Number(value);
  return Number.isFinite(cents) ? brl(cents) : value;
}

function fieldTitle(field: string, pricing: FineLookupPricing | null): string {
  if (field === 'marginCents') return 'Margem';
  const [code, prop] = field.split('.');
  const label = pricing?.sources.find((s) => s.code === code)?.label ?? code;
  return prop === 'enabled' ? `${label} (fonte)` : label;
}

export function historyRows(
  changes: readonly FineLookupPricingChange[],
  pricing: FineLookupPricing | null,
): HistoryRow[] {
  return changes.map((c) => ({
    id: c.id,
    title: fieldTitle(c.field, pricing),
    meta: [c.changedByName, instantText(c.changedAt)].filter((p) => !!p).join(' · '),
    change: `${valueText(c.field, c.oldValue)} → ${valueText(c.field, c.newValue)}`,
  }));
}

/** O texto de duração do saldo; sem gasto médio não há previsão. */
export function balanceCaption(balance: ProviderBalance): string {
  if (balance.daysLeft === null || balance.avgDailySpendCents <= 0)
    return 'Estimado pelo gasto das buscas.';
  const days = balance.daysLeft === 1 ? '1 dia' : `${balance.daysLeft} dias`;
  return `Estimado pelo gasto das buscas. Dura cerca de ${days}, gastando ${brl(balance.avgDailySpendCents)} por dia.`;
}
