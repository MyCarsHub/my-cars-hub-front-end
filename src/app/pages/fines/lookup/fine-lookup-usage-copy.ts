import { brlFromCents } from '../../../utils/fine-display';
import {
  FineLookupLimitReason,
  FineLookupRun,
  FineLookupUsage,
} from '../../../types/fine-lookup.types';

/**
 * FEAT-0617 — frases do uso do mês e da busca de um carro (canvas "Multas automáticas",
 * linha "Fase 2", pranchas 10 a 14). Datas no fuso de Brasília, sem o ano.
 */

const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const DAY_MONTH = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'America/Sao_Paulo',
});

/** "02/12": `yyyy-MM-dd` direto; instante (`...T...Z`) no fuso de Brasília. */
export function dayMonth(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return '—';
  if (iso.length === 10) return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : DAY_MONTH.format(date);
}

/** "dezembro" a partir de `yyyy-MM`. */
export function monthName(month: string): string {
  const m = Number(month.slice(5, 7));
  return MONTHS[m - 1] ?? '';
}

/** O mês anterior a `yyyy-MM`, por nome ("novembro"). */
export function previousMonthName(month: string): string {
  const m = Number(month.slice(5, 7));
  return MONTHS[(m + 10) % 12] ?? '';
}

/** "01/01": o dia em que o mês vira (os limites renovam aí). */
export function renewsOn(month: string): string {
  const m = Number(month.slice(5, 7));
  return `01/${String((m % 12) + 1).padStart(2, '0')}`;
}

export function newFinesText(n: number): string {
  if (n === 0) return 'nenhuma multa nova';
  return n === 1 ? '1 multa nova' : `${n} multas novas`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** O resultado de uma consulta de um carro, numa palavra ou duas. */
export function runResultText(run: FineLookupRun): string {
  if (run.finesCreated > 0) return capitalize(newFinesText(run.finesCreated));
  switch (run.outcome) {
    case 'COMPLETED':
    case 'NOT_FOUND':
      return 'Nenhuma multa nova';
    case 'PENDING':
    case 'CLAIMED':
      return 'Esperando resposta';
    default:
      return 'Sem resposta';
  }
}

/** Card do carro: "Última conferência: 02/12" / "Nenhuma multa nova · Próxima: 02/01". */
export function vehicleLastLine(
  run: FineLookupRun | null,
  nextPassAt: string | null,
): { title: string; detail: string } | null {
  const next = nextPassAt ? `Próxima: ${dayMonth(nextPassAt)}` : null;
  if (!run) return next ? { title: 'Ainda sem conferência', detail: next } : null;
  const parts = [runResultText(run), next].filter((p): p is string => !!p);
  return { title: `Última conferência: ${dayMonth(run.date)}`, detail: parts.join(' · ') };
}

export type SpendState = 'ok' | 'near' | 'reached';

/** Limite atingido: a próxima busca passaria do limite. Perto: a partir de 80%. */
export function spendState(usage: FineLookupUsage): SpendState {
  if (usage.manualSpentCents + usage.manualUnitPriceCents > usage.manualCapCents) return 'reached';
  if (usage.manualSpentCents >= usage.capWarningThresholdCents) return 'near';
  return 'ok';
}

/** Buscas cobradas (ou em andamento) do mês: o gasto dividido pelo preço. */
export function billedLookups(usage: FineLookupUsage): number {
  return usage.manualUnitPriceCents > 0 ? Math.round(usage.manualSpentCents / usage.manualUnitPriceCents) : 0;
}

export function lookupsText(n: number): string {
  return n === 1 ? '1 busca' : `${n} buscas`;
}

/** A frase única de limite (FEAT-0617, critério 6; motivo e data do FEAT-0629). */
export function limitSentence(
  reason: FineLookupLimitReason,
  availableOn: string | null,
  month: string | null,
  isOwner: boolean,
): string {
  const back = availableOn ? ` Volta em ${dayMonth(availableOn)}.` : '';
  if (reason === 'VEHICLE') return `Você chegou ao limite deste mês para este carro.${back}`;
  const of = month ? ` de ${monthName(month)}` : ' do mês';
  const owner = isOwner ? '' : ' Só o dono da conta pode mudar o limite.';
  return `O limite de gasto${of} acabou.${back}${owner}`;
}

/**
 * FEAT-0652 — linha única do cartão "Busca de multas": "Mensal, nos carros alugados no
 * mês · Próxima: 02/01". A próxima data da configuração (`nextRunDate`, já com o dia
 * escolhido) vence a passada do job no uso; sem nenhuma das duas, sai sem a próxima.
 */
export function companySummaryLine(
  plan: string,
  usage: FineLookupUsage | null,
  nextRunDate: string | null = null,
): string {
  const at = nextRunDate ?? usage?.nextPassAt ?? null;
  return at ? `${plan} · Próxima: ${dayMonth(at)}` : plan;
}

/** FEAT-0652 — linha única do "Busca deste carro": "Última conferência: 02/12 · Nenhuma multa nova · Próxima: 02/01". */
export function vehicleSummaryLine(run: FineLookupRun | null, nextPassAt: string | null): string {
  const line = vehicleLastLine(run, nextPassAt);
  return line ? `${line.title} · ${line.detail}` : 'Ainda sem conferência';
}

/** FEAT-0652 — "Última conferência" dentro da folha: data à direita, "25 carros · 1 multa nova" embaixo. */
export function lastCheckRow(usage: FineLookupUsage): { value: string; detail: string } | null {
  if (!usage.lastRun) return null;
  const cars = usage.vehiclesChecked === 1 ? '1 carro' : `${usage.vehiclesChecked} carros`;
  return { value: dayMonth(usage.lastRun.date), detail: `${cars} · ${newFinesText(usage.newFines)}` };
}

/**
 * FEAT-0652 — "Gasto com buscas em dezembro" dentro da folha: "<gasto> de <limite>"
 * (`manualSpentCents` de `manualCapCents`).
 */
export function spendRow(usage: FineLookupUsage): {
  title: string;
  detail: string;
  value: string;
  state: SpendState;
} {
  const n = billedLookups(usage);
  const state = spendState(usage);
  const runs = n === 0 ? 'Nenhuma busca com Buscar agora' : `${lookupsText(n)} com Buscar agora`;
  return {
    title: `Gasto com buscas em ${monthName(usage.month)}`,
    detail: state === 'reached' ? `${runs} · Volta em ${renewsOn(usage.month)}` : runs,
    value: `${brlFromCents(usage.manualSpentCents)} de ${brlFromCents(usage.manualCapCents)}`,
    state,
  };
}
