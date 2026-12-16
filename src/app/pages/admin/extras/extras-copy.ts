import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import type { FilterChipOption } from '../../../components/filter-chip-group/filter-chip-group';
import { formatBrl } from '../../../pipes/brl.pipe';
import { BUSINESS_TIME_ZONE } from '../../../utils/business-clock';
import { formatDayMonthTime, formatTime, parseServerTime } from '../../../utils/server-time';
import type {
  ExtraChargeAction,
  ExtraChargePoster,
  ExtraChargeResolution,
  ExtraChargeRow,
} from '../../../types/admin-extra-charges.types';

/**
 * Textos e regras de apresentação de Extras de uso (admin). Tudo puro, para o spec fixar o
 * relógio e a página ficar só com estado.
 */

export interface ChipView {
  label: string;
  tone: StatusChipTone;
}

const KIND_LABEL: Record<string, string> = {
  FINES_FREQUENCY_MONTHLY: 'Multas mensal',
  FINES_FREQUENCY_BIWEEKLY: 'Multas quinzenal',
  FINES_FREQUENCY_WEEKLY: 'Multas semanal',
  FINES_MANUAL_LOOKUP: 'Consulta de multa avulsa',
};

/** Tipo do extra em português; um tipo novo do servidor aparece cru, sem quebrar a tela. */
export function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? kind;
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** `2026-11-01` → "nov/2026" (data pura, sem fuso). */
export function periodLabel(periodMonth: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})/.exec(periodMonth ?? '');
  if (!match) return '—';
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${month}/${match[1]}` : '—';
}

/** Cor só no chip: Falhou (fila morta) e Sem conferência (item no Stripe, conferência esgotada). */
export function statusChip(status: string): ChipView {
  if (status === 'FAILED') return { label: 'Falhou', tone: 'red' };
  if (status === 'POSTED') return { label: 'Sem conferência', tone: 'amber' };
  return { label: status, tone: 'neutral' };
}

const ACTION_ORDER: readonly ExtraChargeAction[] = ['ADOPT', 'WITHDRAW', 'CANCEL'];

/**
 * As ações que a linha mostra: só as que a API devolveu para ela, e só para quem pode operar
 * (`plataforma.operar`; o servidor confere de novo).
 */
export function rowActions(row: ExtraChargeRow, canOperate: boolean): ExtraChargeAction[] {
  if (!canOperate) return [];
  return ACTION_ORDER.filter((action) => row.actions.includes(action));
}

/** "<quantidade> × <preço unitário>": `quantity` e `unitCents` da linha, como a API manda. */
export function quantityLine(row: ExtraChargeRow): string {
  return `${row.quantity} × ${formatBrl(row.unitCents)}`;
}

export interface FailureView {
  sentence: string;
  /** O motivo cru, para quem vai ao log ou ao Stripe. */
  code: string | null;
}

/** O motivo em português, com o código cru ao lado. */
export function failureView(row: ExtraChargeRow): FailureView {
  const code = row.reason?.trim() || null;
  if (row.status === 'POSTED') {
    return {
      sentence: `O item está no Stripe, mas a conferência falhou ${row.attempts} ${row.attempts === 1 ? 'vez' : 'vezes seguidas'}.`,
      code,
    };
  }
  if (!row.stripeSubscriptionId) {
    return { sentence: 'Não chegou a uma assinatura no Stripe.', code };
  }
  if (code?.startsWith('MAX_ATTEMPTS:')) {
    return {
      sentence: `Desistiu depois de ${row.attempts} tentativas. Pode ter ficado um item no Stripe.`,
      code,
    };
  }
  if (code?.startsWith('STRIPE_REJECTED:')) {
    return { sentence: 'O Stripe recusou o item.', code };
  }
  return { sentence: 'Não foi confirmada no Stripe.', code };
}

const DAY_KEY = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** "hoje, 14:45" ou "02/12, 14:45" no fuso do negócio; "—" sem data. */
export function whenShort(value: string | null | undefined, now: number): string {
  const date = parseServerTime(value);
  if (!date) return '—';
  if (DAY_KEY.format(date) === DAY_KEY.format(new Date(now))) return `hoje, ${formatTime(date)}`;
  return formatDayMonthTime(date);
}

/** "02/12 às 10:15"; "—" sem data. */
export function whenAt(value: string | null | undefined): string {
  const date = parseServerTime(value);
  return date ? formatDayMonthTime(date).replace(', ', ' às ') : '—';
}

/** O job roda a cada 15 min (`ExtraChargePosterJob`, back end); a API não manda o intervalo. */
export const POSTER_INTERVAL_LABEL = '15 min';

export interface TallyItem {
  count: number;
  label: string;
}

/** As contagens que o desenho mostra, na ordem dele (cancelados e retirados ficam no log). */
const TALLY_KEYS: readonly (readonly [string, string])[] = [
  ['lancados', 'lançados'],
  ['faturados', 'faturados'],
  ['falhas', 'falhas'],
  ['fila_morta', 'na fila morta'],
  ['alertas', 'alertas'],
];

/** `lancados=3 faturados=2 ...` → contagens; `null` quando não é o formato de contagens. */
export function parseTally(summary: string | null | undefined): TallyItem[] | null {
  if (!summary || summary.startsWith('ERRO:')) return null;
  const values = new Map<string, number>();
  for (const part of summary.trim().split(/\s+/)) {
    const [key, raw] = part.split('=');
    const n = Number(raw);
    if (key && Number.isFinite(n)) values.set(key, n);
  }
  if (values.size === 0) return null;
  return TALLY_KEYS.map(([key, label]) => ({ count: values.get(key) ?? 0, label }));
}

export interface PosterAlert {
  title: string;
  hint: string;
}

export interface PosterView {
  chip: ChipView;
  /** Aviso do topo quando o envio parou (continua com a lista vazia). */
  alert: PosterAlert | null;
  lastRun: string;
  result: string;
  lastOk: string;
  interval: string;
  tally: TallyItem[] | null;
  /** `ERRO:<Classe>` da última passada, quando ela caiu. */
  errorCode: string | null;
}

const STALE_TITLE: Record<string, string> = {
  NO_RECENT_RUN: 'Sem execução há mais de 1 hora.',
  KILL_SWITCH: 'Desligado na configuração (chave de emergência).',
  NO_STRIPE_KEY: 'Desligado: Stripe sem chave.',
};
const STALE_HINT = 'Ele roda a cada 15 minutos. Veja o Render antes de resolver linhas.';

/** Batimento do lançador de extras: Em dia, Parado (com o motivo) ou ainda sem execução. */
export function posterView(poster: ExtraChargePoster | null, now: number): PosterView {
  if (!poster) {
    return {
      chip: { label: 'Sem execução', tone: 'neutral' },
      alert: { title: 'Ainda não rodou nenhuma vez.', hint: STALE_HINT },
      lastRun: '—',
      result: '—',
      lastOk: '—',
      interval: POSTER_INTERVAL_LABEL,
      tally: null,
      errorCode: null,
    };
  }
  const errorCode = poster.lastSummary?.startsWith('ERRO:') ? poster.lastSummary : null;
  const stale = poster.stale;
  return {
    chip: stale ? { label: 'Parado', tone: 'red' } : { label: 'Em dia', tone: 'green' },
    alert: stale
      ? { title: STALE_TITLE[poster.staleReason ?? ''] ?? 'Parado.', hint: STALE_HINT }
      : null,
    lastRun: whenShort(poster.lastRunAt, now),
    result: poster.lastRunAt ? (poster.lastOk ? 'Sem erro' : 'Erro') : '—',
    lastOk: whenShort(poster.lastOkAt, now),
    interval: POSTER_INTERVAL_LABEL,
    tally: parseTally(poster.lastSummary),
    errorCode,
  };
}

export interface ActionCopy {
  button: string;
  /** Uma linha na linha aberta: o que a ação faz. */
  explain: string;
  title: string;
  lead: string;
  note: string;
  confirm: string;
}

export const ACTION_COPY: Record<ExtraChargeAction, ActionCopy> = {
  ADOPT: {
    button: 'Adotar',
    explain: 'o item no Stripe vale. A linha vira lançada, ou faturada se já entrou numa fatura.',
    title: 'Adotar o item do Stripe?',
    lead: 'O item no Stripe vale. A linha vira lançada, ou faturada se já entrou numa fatura. A empresa é cobrada por ele.',
    note: 'Antes de mudar, conferimos o Stripe de novo. Se o item não estiver mais lá, nada muda e avisamos para usar Cancelar. Se ele estiver pendente numa assinatura que não é mais a atual da empresa, nada muda e avisamos para usar Retirar. Fica na auditoria.',
    confirm: 'Adotar',
  },
  WITHDRAW: {
    button: 'Retirar',
    explain: 'apaga o item pendente no Stripe e cancela a linha.',
    title: 'Retirar do Stripe?',
    lead: 'Vamos apagar o item pendente no Stripe e cancelar esta linha. A empresa não é cobrada por ele.',
    note: 'Antes de apagar, conferimos o Stripe de novo. Se o item já entrou numa fatura, avisamos para usar Adotar. Se a linha mudar enquanto conferimos, avisamos para recarregar e conferir. Fica na auditoria.',
    confirm: 'Retirar do Stripe',
  },
  CANCEL: {
    button: 'Cancelar',
    explain: 'cancela só aqui. Não dá se ainda houver item no Stripe.',
    title: 'Cancelar esta linha?',
    lead: 'Cancelamos só aqui, sem mexer no Stripe. A empresa não é cobrada por ela.',
    note: 'Antes de cancelar, conferimos o Stripe de novo. Se ainda houver item pendente lá, nada muda e avisamos para usar Retirar. Se ele já entrou numa fatura, nada muda e avisamos para usar Adotar. Fica na auditoria.',
    confirm: 'Cancelar linha',
  },
};

/** O aviso de sucesso, a partir do que o servidor diz que aconteceu. */
export function resolutionMessage(res: ExtraChargeResolution): string {
  if (res.action === 'WITHDRAW') return 'Item retirado do Stripe e linha cancelada.';
  if (res.toStatus === 'INVOICED') return 'Linha adotada: já está numa fatura.';
  if (res.toStatus === 'POSTED') return 'Linha adotada: lançada no Stripe.';
  if (res.toStatus === 'CANCELED') return 'Linha cancelada.';
  return 'Linha resolvida.';
}

export type StatusFilter = 'ALL' | 'FAILED' | 'POSTED';
export type KindFilter = 'ALL' | 'FINES_FREQUENCY_MONTHLY' | 'FINES_FREQUENCY_BIWEEKLY' | 'FINES_FREQUENCY_WEEKLY' | 'FINES_MANUAL_LOOKUP';

export const STATUS_OPTIONS: readonly FilterChipOption<StatusFilter>[] = [
  { value: 'ALL', label: 'Todas' },
  { value: 'FAILED', label: 'Falhou' },
  { value: 'POSTED', label: 'Sem conferência' },
];

export const KIND_OPTIONS: readonly FilterChipOption<KindFilter>[] = [
  { value: 'ALL', label: 'Todos' },
  { value: 'FINES_FREQUENCY_MONTHLY', label: 'Multas mensal' },
  { value: 'FINES_FREQUENCY_WEEKLY', label: 'Multas semanal' },
  { value: 'FINES_FREQUENCY_BIWEEKLY', label: 'Multas quinzenal' },
  { value: 'FINES_MANUAL_LOOKUP', label: 'Consulta avulsa' },
];

export interface ExtrasFilters {
  status: StatusFilter;
  kind: KindFilter;
}

export const NO_FILTERS: ExtrasFilters = { status: 'ALL', kind: 'ALL' };

/** Filtros na tela: a API devolve só o que pede conferência, sem filtro. */
export function applyFilters(rows: readonly ExtraChargeRow[], f: ExtrasFilters): ExtraChargeRow[] {
  return rows.filter(
    (r) => (f.status === 'ALL' || r.status === f.status) && (f.kind === 'ALL' || r.kind === f.kind),
  );
}

export function activeFilterCount(f: ExtrasFilters): number {
  return (f.status === 'ALL' ? 0 : 1) + (f.kind === 'ALL' ? 0 : 1);
}

/** "3 linhas · mais antigas primeiro" / "1 de 3 linhas · ...". */
export function countLine(shown: number, total: number, limit: number): string {
  const noun = total === 1 ? 'linha' : 'linhas';
  const head = shown === total ? `${total} ${noun}` : `${shown} de ${total} ${noun}`;
  const cap = total >= limit ? ` · as ${limit} mais antigas` : ' · mais antigas primeiro';
  return head + cap;
}
