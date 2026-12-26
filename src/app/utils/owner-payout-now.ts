import type { StatusChipTone } from '../components/core/status-chip/status-chip';
import type { PayoutHeroState } from '../components/owner-payouts/payout-hero';
import { formatBRL } from '../types/dashboard.types';
import type { PeriodStatement } from '../types/owner-period.types';
import type { OwnerPayoutRow, PayoutFrequency, PeriodBreakdown } from '../types/owner.types';
import { fullDate, monthWord, payoutChip } from './owners-view';
import { canMarkPeriod, dayMonth, feeShort, frequencyNoun, periodShort } from './payout-periods';
import { type BreakdownChip, breakdownChip } from './period-breakdown';

/**
 * O repasse que a página do proprietário mostra no visual novo e o que fazer com ele. O dinheiro
 * vem pronto do back; aqui só se escolhe o período e as palavras.
 */

/** `open`: ainda corre. `ready`: fechou e falta marcar. `none`: fechou sem nada a repassar. */
export type PayoutState = 'open' | 'ready' | 'paid' | 'none';

/**
 * O mês fechado em R$ 0,00 vem do back como a repassar mesmo sem nada recebido: aqui ele é `none`,
 * nunca a ação sugerida. `totalCents` nulo: o back não disse o valor, então segue a marcar.
 */
export function payoutState(
  p: Pick<PeriodBreakdown, 'status' | 'end'> & { readonly totalCents: number | null },
  today: string,
): PayoutState {
  if (p.status === 'PAID') return 'paid';
  if (!canMarkPeriod(p, today)) return 'open';
  return p.status === 'NOT_RECEIVED' || p.totalCents === 0 ? 'none' : 'ready';
}

/** O estado de um extrato; o que um repasse posterior já pagou conta como repassado. */
export function statementState(
  s: Pick<PeriodStatement, 'status' | 'period' | 'totalCents' | 'settledLater'>,
  today: string,
): PayoutState {
  return s.settledLater ? 'paid' : payoutState({ ...s, end: s.period.end }, today);
}

/** O rosto do cartão grande em cada estado. */
export function heroLook(state: PayoutState | null): PayoutHeroState {
  return state === 'paid' || state === 'none' ? state : 'due';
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
export function periodChip(
  p: Pick<PeriodBreakdown, 'status' | 'paidOn' | 'end' | 'totalCents'>,
  today: string,
): BreakdownChip {
  if (p.status !== 'PENDING') return breakdownChip(p, today);
  return payoutChip(payoutState(p, today) === 'none' ? 'NOT_RECEIVED' : 'PENDING');
}

const NOTHING_RECEIVED = 'Nada foi recebido neste período, então não há repasse.';

/** Por que um período fechado não tem o que repassar. */
export function nothingDueLine(p: Pick<PeriodBreakdown, 'status' | 'totalCents'>): string {
  return p.status === 'NOT_RECEIVED'
    ? NOTHING_RECEIVED
    : `O total deste período é ${formatBRL(p.totalCents)}, então não há o que repassar.`;
}

export const READER_READY = 'O período fechou. Falta marcar como repassado.';
export const READER_OPEN = 'O período ainda está aberto e o valor pode mudar.';

/** The same line for who only reads payouts: what is missing, never an order to pay or to mark. */
export function readerStateLine(p: PeriodBreakdown, state: PayoutState): string {
  if (state === 'ready') return READER_READY;
  return state === 'open' ? READER_OPEN : stateLine(p, state, null);
}

/** A frase do cartão: o que falta, ou o que já foi feito. */
export function stateLine(
  p: PeriodBreakdown,
  state: PayoutState,
  pixKey: string | null,
): string {
  if (state === 'paid') {
    if (p.paidInStart && p.paidInEnd) {
      return `Repassado junto com ${periodWord({ key: '', start: p.paidInStart, end: p.paidInEnd })}.`;
    }
    return p.paidOn ? `Repassado em ${fullDate(p.paidOn)}.` : 'Repassado.';
  }
  if (state === 'none') return nothingDueLine(p);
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
