import type { FineLookupLimitReason, FineLookupUsage } from '../../../types/fine-lookup.types';
import { brlFromCents } from '../../../utils/fine-display';
import { dayMonth, monthName, renewsOn } from './fine-lookup-usage-copy';

/**
 * O gasto do mês na confirmação do "Buscar agora" (canvas "Frequência e Buscar agora (14/12)",
 * pranchas 30 a 38): cabe, passaria do limite com esta busca, ou o limite já acabou. Conta
 * feita no cliente com o uso do mês (`manualSpentCents`, `manualCapCents`) e o preço do
 * servidor; o 400 do POST continua sendo a palavra final.
 */
export type NowBudgetState = 'ok' | 'over' | 'hit';

export interface NowBudget {
  readonly state: NowBudgetState;
  /** "dezembro". */
  readonly month: string;
  /** "<gasto> de <limite>": `manualSpentCents` de `manualCapCents`, em reais. */
  readonly spentOf: string;
  /** O que ainda cabe no mês: o limite menos o gasto. */
  readonly left: string;
  readonly cap: string;
  /** 0 a 100, a barra do gasto. */
  readonly percent: number;
  /** "01/01": o dia em que o mês vira e o limite renova. */
  readonly renewsOn: string;
}

export function nowBudget(usage: FineLookupUsage | null, priceCents: number): NowBudget | null {
  if (!usage) return null;
  const spent = usage.manualSpentCents;
  const cap = usage.manualCapCents;
  const state: NowBudgetState = spent >= cap ? 'hit' : spent + priceCents > cap ? 'over' : 'ok';
  return {
    state,
    month: monthName(usage.month),
    spentOf: `${brlFromCents(spent)} de ${brlFromCents(cap)}`,
    left: brlFromCents(Math.max(0, cap - spent)),
    cap: brlFromCents(cap),
    percent: cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 100,
    renewsOn: renewsOn(usage.month),
  };
}

/** O limite que segura esta busca: o 400 do POST, ou a conta com o uso do mês. */
export interface NowLimit {
  readonly reason: FineLookupLimitReason;
  /**
   * Ainda sobra dinheiro, mas esta busca passa do limite: "Limite quase no fim", não
   * "Limite atingido" (revisão a frio de 14/12).
   */
  readonly near: boolean;
  /** A frase principal, sem a data. */
  readonly text: string;
  /** "01/01", ou `null` quando ninguém sabe a data (400 sem o campo, limite do carro). */
  readonly backOn: string | null;
}

export function nowLimit(
  budget: NowBudget | null,
  hit: { reason: FineLookupLimitReason; availableOn: string | null } | null,
  price: string,
): NowLimit | null {
  if (hit?.reason === 'VEHICLE') {
    return {
      reason: 'VEHICLE',
      near: false,
      text: 'Você chegou ao limite deste mês para este carro.',
      backOn: hit.availableOn ? dayMonth(hit.availableOn) : null,
    };
  }
  const state = budget?.state ?? null;
  if (!hit && state !== 'over' && state !== 'hit') return null;
  const backOn = hit?.availableOn ? dayMonth(hit.availableOn) : (budget?.renewsOn ?? null);
  if (budget && state === 'over') {
    return {
      reason: 'SPEND',
      near: true,
      text: `Esta busca custa ${price} por veículo, e só sobram ${budget.left} dos ${budget.cap} de ${budget.month}.`,
      backOn,
    };
  }
  if (budget && state === 'hit') {
    return {
      reason: 'SPEND',
      near: false,
      text: `Você já usou os ${budget.cap} do limite de ${budget.month}.`,
      backOn,
    };
  }
  // O 400 chegou com o uso dizendo que cabia (outra busca gastou no meio tempo).
  const of = budget ? ` de ${budget.month}` : ' do mês';
  return { reason: 'SPEND', near: false, text: `O limite de gasto${of} acabou.`, backOn };
}
