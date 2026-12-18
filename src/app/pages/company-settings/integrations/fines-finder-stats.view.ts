import { brlFromCents } from '../../../utils/fine-display';
import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import type { SegmentedTabsOption } from '../../../components/core/segmented-tabs/segmented-tabs';
import type {
  FineLookupHistoryItem,
  FineLookupStats,
  FineLookupStatsPeriod,
} from '../../../types/fine-lookup-stats.types';
import { dayMonth } from '../../fines/lookup/fine-lookup-usage-copy';

/**
 * FEAT-0676 — textos do período, do "Por mês" e das "Últimas buscas" do Buscador de multas
 * (canvas `MultRedIntegracaoMultas`). Nenhuma conta de dinheiro: os centavos vêm somados do
 * servidor e aqui só ganham o formato pt-BR.
 */

export const PERIOD_OPTIONS: readonly SegmentedTabsOption<FineLookupStatsPeriod>[] = [
  { value: 'MONTH', label: 'Este mês', testId: 'finder-period-MONTH' },
  { value: 'QUARTER', label: '3 meses', testId: 'finder-period-QUARTER' },
  { value: 'ALL', label: 'Tudo', testId: 'finder-period-ALL' },
];

/** Linhas do "Últimas buscas" pedidas ao servidor (o quadro mostra dez). */
export const HISTORY_PAGE_SIZE = 10;

const SHORT_MONTHS = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const PERIOD_NOTE: Readonly<Record<FineLookupStatsPeriod, string>> = {
  MONTH: 'este mês',
  QUARTER: 'últimos 3 meses',
  ALL: 'todo o histórico',
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** As linhas de apoio dos cinco números; o número grande vai cru para o `KpiCard`. */
export interface StatsKpiDetails {
  readonly lookups: string;
  readonly fines: string;
  readonly amount: string;
}

export function statsKpiDetails(stats: FineLookupStats): StatsKpiDetails {
  const { lookups, fines } = stats;
  return {
    lookups: `${plural(lookups.scheduled, 'automática', 'automáticas')} · ${plural(lookups.oneOff, 'avulsa', 'avulsas')}`,
    fines: `em ${plural(fines.vehicles, 'carro', 'carros')}`,
    amount: fines.open === 1 ? '1 ainda em aberto' : `${fines.open} ainda em aberto`,
  };
}

export function periodNote(period: FineLookupStatsPeriod): string {
  return PERIOD_NOTE[period];
}

export interface MonthRow {
  readonly key: string;
  readonly label: string;
  readonly lookups: number;
  readonly spent: string;
  readonly fines: number;
  /** Largura da barra, em %, pela quantidade de consultas (contagem, não dinheiro). */
  readonly bar: number;
}

/** O servidor manda do mais recente ao mais antigo; o quadro lê do mais antigo ao atual. */
export function monthRows(stats: FineLookupStats): MonthRow[] {
  const most = stats.months.reduce((max, m) => Math.max(max, m.lookups), 0);
  return [...stats.months].reverse().map((m) => ({
    key: m.month,
    label: SHORT_MONTHS[Number(m.month.slice(5, 7)) - 1] ?? m.month,
    lookups: m.lookups,
    spent: brlFromCents(m.billedCents),
    fines: m.finesFound,
    bar: most > 0 ? Math.round((m.lookups / most) * 100) : 0,
  }));
}

export interface HistoryRow {
  readonly key: string;
  readonly date: string;
  readonly title: string;
  readonly subtitle: string | null;
  readonly type: string;
  readonly result: { readonly label: string; readonly tone: StatusChipTone };
  readonly cost: string;
  readonly billed: boolean;
}

const WAITING = new Set(['PENDING', 'CLAIMED']);
const ANSWERED = new Set(['COMPLETED', 'NOT_FOUND']);

function resultOf(item: FineLookupHistoryItem): HistoryRow['result'] {
  if (item.finesFound > 0) {
    return { label: plural(item.finesFound, 'multa', 'multas'), tone: 'amber' };
  }
  if (item.kind === 'SCHEDULED') {
    return item.lookups > 0 && item.failed >= item.lookups
      ? { label: 'Falhou', tone: 'red' }
      : { label: 'Nada encontrado', tone: 'neutral' };
  }
  if (item.outcome && WAITING.has(item.outcome)) {
    return { label: 'Esperando resposta', tone: 'neutral' };
  }
  if (item.outcome && ANSWERED.has(item.outcome)) {
    return { label: 'Nada encontrado', tone: 'neutral' };
  }
  return { label: 'Falhou', tone: 'red' };
}

function vehicleName(item: FineLookupHistoryItem): string | null {
  const name = [item.brand, item.model].filter((p): p is string => !!p).join(' ');
  return name === '' ? null : name;
}

/** Uma linha por busca avulsa; a passada automática de um dia vem agrupada. */
export function historyRow(item: FineLookupHistoryItem, index: number): HistoryRow {
  const grouped = item.kind === 'SCHEDULED';
  const billed = item.billedCents != null;
  return {
    key: item.runId ?? `${item.kind}-${item.day}-${index}`,
    date: dayMonth(item.day),
    title: grouped ? 'Busca automática' : (item.plate ?? 'Carro removido'),
    subtitle: grouped
      ? `${plural(item.lookups, 'carro', 'carros')} · ${plural(item.lookups, 'consulta', 'consultas')}`
      : vehicleName(item),
    type: grouped ? 'Automática' : 'Avulsa',
    result: resultOf(item),
    // `null` = não cobrado, como o contrato diz; a tela não supõe "grátis" (a semanal entra na fatura).
    cost: billed ? brlFromCents(item.billedCents) : 'Não cobrada',
    billed,
  };
}
