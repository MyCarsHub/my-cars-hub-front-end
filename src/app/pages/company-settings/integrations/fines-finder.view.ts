import { brlFromCents } from '../../../utils/fine-display';
import { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { FineLookupRun, FineLookupUsage } from '../../../types/fine-lookup.types';
import { scheduleName } from '../../fines/lookup/fine-lookup-schedule';
import { fineLookupStatus } from '../../fines/lookup/fine-lookup-status';
import { dayMonth, monthName, runResultText } from '../../fines/lookup/fine-lookup-usage-copy';

/**
 * FEAT-0678 — o Buscador de multas como app das Integrações (canvas "Multas: redesenho (15/12)",
 * `MultRedIntegracoes` e `MultRedIntegracaoMultas`). Só textos: todo número de dinheiro vem
 * pronto do servidor e aqui só ganha o formato pt-BR. A tela nunca diz de onde vêm os dados.
 */

export const FINES_FINDER_ROUTE = '/configuracoes/integracoes/buscador-de-multas';

export const FINES_FINDER_NAME = 'Buscador de multas';

/** Ativo = alguma busca automática valendo (a que o job aplica, não só a escolhida). */
export function finderActive(settings: FineLookupSettings): boolean {
  return settings.effectiveFrequency !== 'NONE';
}

/** "Ativa" / "Sem busca automática": o mesmo chip do cartão da página Multas (`fineLookupStatus`). */
export function finderChip(settings: FineLookupSettings): string {
  return fineLookupStatus(settings, null).label;
}

/** "Busca mensal, todo dia 2 · próxima 02/01"; desligada, vazia (o chip já diz). */
export function finderScheduleLine(
  settings: FineLookupSettings,
  usage: FineLookupUsage | null,
): string {
  const status = fineLookupStatus(settings, usage);
  if (!status.on) return '';
  const name = scheduleName(settings);
  const plan = `Busca ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
  return status.next ? `${plan} · próxima ${status.next}` : plan;
}

/** "multas em dezembro" (o número vai à parte, grande). */
export function finesFoundLabel(count: number, month: string): string {
  return `${count === 1 ? 'multa' : 'multas'} em ${monthName(month)}`;
}

export function lookupsLabel(count: number): string {
  return count === 1 ? '1 consulta' : `${count} consultas`;
}

export function carsCheckedLabel(count: number): string {
  return count === 1 ? '1 carro conferido' : `${count} carros conferidos`;
}

/** Gasto do mês e o limite, os dois em centavos do servidor. */
export function spendFact(usage: FineLookupUsage): { spent: string; cap: string } {
  return { spent: brlFromCents(usage.manualSpentCents), cap: brlFromCents(usage.manualCapCents) };
}

/** A última consulta, numa linha: data, resultado e custo ("Não cobrada" quando o servidor não cobrou). */
export function lastRunRow(run: FineLookupRun): {
  date: string;
  result: string;
  cost: string;
  billed: boolean;
  found: boolean;
} {
  return {
    date: dayMonth(run.date),
    result: runResultText(run),
    cost: run.billedCents == null ? 'Não cobrada' : brlFromCents(run.billedCents),
    billed: run.billedCents != null,
    found: run.finesCreated > 0,
  };
}
