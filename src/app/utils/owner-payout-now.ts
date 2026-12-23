import type { StatusChipTone } from '../components/core/status-chip/status-chip';
import type { PeriodStatement } from '../types/owner-period.types';
import type { OwnerPayoutRow, PayoutFrequency, PeriodBreakdown } from '../types/owner.types';
import { fullDate, monthWord, payoutChip } from './owners-view';
import { canMarkPeriod, dayMonth, feeShort, frequencyNoun, periodShort } from './payout-periods';
import { type BreakdownChip, breakdownChip } from './period-breakdown';

/**
 * O repasse que a página do proprietário mostra no visual novo e o que fazer com ele. O dinheiro
 * vem pronto do back; aqui só se escolhe o período e as palavras.
 */

/** `open`: ainda corre. `ready`: fechou e falta marcar. `none`: nada foi recebido. */
export type PayoutState = 'open' | 'ready' | 'paid' | 'none';

export function payoutState(
  p: Pick<PeriodBreakdown, 'status' | 'end'>,
  today: string,
): PayoutState {
  if (p.status === 'PAID') return 'paid';
  if (!canMarkPeriod(p, today)) return 'open';
  return p.status === 'NOT_RECEIVED' ? 'none' : 'ready';
}

/** Todos os períodos do proprietário, do mais novo. */
export function allPeriods(rows: readonly OwnerPayoutRow[]): PeriodBreakdown[] {
  return rows.flatMap((r) => r.periods ?? []).sort((a, b) => b.start.localeCompare(a.start));
}

/** Os que já dá para marcar, do mais antigo: é nessa ordem que se paga. */
export function readyPeriods(rows: readonly OwnerPayoutRow[], today: string): PeriodBreakdown[] {
  return allPeriods(rows)
    .filter((p) => payoutState(p, today) === 'ready')
    .reverse();
}

/** O período em foco: o escolhido, o mais antigo a marcar ou o de hoje. */
export function focusPeriod(
  rows: readonly OwnerPayoutRow[],
  chosen: string | null,
  today: string,
): PeriodBreakdown | null {
  const all = allPeriods(rows);
  return (
    all.find((p) => p.key === chosen) ??
    readyPeriods(rows, today)[0] ??
    all.find((p) => p.start <= today && today <= p.end) ??
    all[0] ??
    null
  );
}

/** "dezembro" no mês cheio, "14/12 a 20/12" no resto. */
export function periodWord(p: Pick<PeriodBreakdown, 'key' | 'start' | 'end'>): string {
  // Só o mês cheio vira nome de mês: `periodShort` decide, e devolve o intervalo nos outros.
  const short = periodShort({ ...p, frequency: 'MONTHLY' });
  return short.includes('/') ? short : monthWord(p.start.slice(0, 7));
}

/** O que falta sair tem um nome só, aberto ou fechado: "A repassar", como na lista. */
export function periodChip(p: Pick<PeriodBreakdown, 'status' | 'paidOn' | 'end'>, today: string): BreakdownChip {
  return p.status === 'PENDING' ? payoutChip('PENDING') : breakdownChip(p, today);
}

/** A frase do cartão: o que falta, ou o que já foi feito. */
export function stateLine(
  p: Pick<PeriodBreakdown, 'key' | 'start' | 'end' | 'paidOn' | 'paidInStart' | 'paidInEnd'>,
  state: PayoutState,
  pixKey: string | null,
): string {
  if (state === 'paid') {
    if (p.paidInStart && p.paidInEnd) {
      return `Repassado junto com ${periodWord({ key: '', start: p.paidInStart, end: p.paidInEnd })}.`;
    }
    return p.paidOn ? `Repassado em ${fullDate(p.paidOn)}.` : 'Repassado.';
  }
  if (state === 'none') return 'Nada foi recebido neste período, então não há repasse.';
  if (state === 'ready') {
    return pixKey
      ? `Faça o Pix pelo seu banco, na chave ${pixKey}, e marque aqui.`
      : 'Faça o Pix pelo seu banco e marque aqui.';
  }
  const word = periodWord(p);
  return word.includes('/')
    ? `Dá para marcar como repassado depois de ${dayMonth(p.end)}, quando o período fecha.`
    : `Dá para marcar como repassado quando ${word} fechar.`;
}

export function receivedLabel(frequency: PayoutFrequency): string {
  return `Recebido ${frequency === 'MONTHLY' ? 'no' : 'na'} ${frequencyNoun(frequency)}`;
}

export function ownFeeLabel(s: Pick<PeriodStatement, 'feeType' | 'feeValue'>): string {
  return s.feeType === 'PERCENT' ? `Sua taxa, ${feeShort(s.feeType, s.feeValue)}` : 'Sua taxa';
}

/** Largura da parte da taxa na barra, em %; `null` sem barra (nada recebido, ou taxa maior). */
export function feeShare(s: Pick<PeriodStatement, 'rentCents' | 'feeCents'>): number | null {
  if (s.rentCents <= 0 || s.feeCents < 0 || s.feeCents > s.rentCents) return null;
  return (s.feeCents / s.rentCents) * 100;
}

/** "2 alugados", no topo do cartão de carros. */
export function rentedChip(statuses: readonly (string | null)[]): {
  tone: StatusChipTone;
  label: string;
} {
  const n = statuses.filter((s) => s === 'RENTED').length;
  if (n === 0) return { tone: 'neutral', label: 'Nenhum alugado' };
  return { tone: 'blue', label: n === 1 ? '1 alugado' : `${n} alugados` };
}
