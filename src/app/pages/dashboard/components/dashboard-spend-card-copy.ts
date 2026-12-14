import { BillingSummary } from '../../../types/billing.types';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { ChargeRow, chargeRows } from '../../billing/billing-charges';
import {
  SpendState,
  monthName,
  newFinesText,
  spendState,
} from '../../fines/lookup/fine-lookup-usage-copy';
import { formatCents } from '../../billing/billing-format';

/**
 * Cartão "Você paga ao MyCarsHub" do painel (canvas "Multas e Assinatura", linha "Gastos do mês
 * (14/12)", aprovado com três mudanças). Funções puras: o cartão só liga os dados às frases.
 */

const MONTH_KEY = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  timeZone: 'America/Sao_Paulo',
});

/** `yyyy-MM` de hoje em Brasília, quando o uso da busca não veio. */
export function currentMonthKey(now: Date): string {
  return MONTH_KEY.format(now).slice(0, 7);
}

/** "dezembro": o mês do uso, ou o de hoje. */
export function spendMonth(usage: FineLookupUsage | null, now: Date): string {
  return monthName(usage?.month ?? currentMonthKey(now));
}

/**
 * As linhas da Assinatura, sem a de consultas avulsas quando não houve consulta no mês: o
 * cartão não mostra "R$ 0,00" de algo que não aconteceu (mudança (c) do dono, 14/12).
 */
export function spendRows(summary: BillingSummary | null): ChargeRow[] {
  const lines = summary?.whatYouPay?.lines ?? [];
  const rows = chargeRows(summary);
  return rows.filter((_, i) => {
    const line = lines[i];
    return !(line?.kind === 'FINES_MANUAL_LOOKUP' && !line.quantity && !line.amountCents);
  });
}

export interface UsageLine {
  title: string;
  sub: string;
  /** Nulo sem Buscar agora no mês: sem barra de R$ 0,00. */
  pct: number | null;
  state: SpendState;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * "Busca de multas em dezembro" / "Buscar agora: R$ 8,70 de R$ 50,00 · 2 multas novas". Sem
 * gasto no mês sai a parte do Buscar agora e a barra, e fica só o número de multas.
 */
export function usageLine(usage: FineLookupUsage): UsageLine {
  const title = `Busca de multas em ${monthName(usage.month)}`;
  const fines = newFinesText(usage.newFines);
  const state = spendState(usage);
  if (usage.manualSpentCents <= 0) return { title, sub: capitalize(fines), pct: null, state };
  const cap = usage.manualCapCents;
  const pct = cap > 0 ? Math.min(100, Math.round((usage.manualSpentCents / cap) * 100)) : 100;
  const spend = `Buscar agora: ${formatCents(usage.manualSpentCents)} de ${formatCents(cap)}`;
  return { title, sub: `${spend} · ${fines}`, pct, state };
}

/** Gerente (mudança (b)): só a contagem, sem dinheiro. */
export function managerFinesText(newFines: number): string {
  if (newFines === 0) return 'Nenhuma multa encontrada pela busca neste mês';
  return newFines === 1
    ? '1 multa encontrada pela busca neste mês'
    : `${newFines} multas encontradas pela busca neste mês`;
}
