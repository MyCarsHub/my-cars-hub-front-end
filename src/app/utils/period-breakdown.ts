import { StatusChipTone } from '../components/core/status-chip/status-chip';
import { formatBRL } from '../types/dashboard.types';
import { dayMonth, periodRange } from './payout-periods';

/**
 * Um período de repasse como a tela o mostra (operador e área do proprietário). Os valores vêm
 * prontos do back (`PeriodBreakdownDto`, `OwnerAreaPayoutPeriodDto`): aqui só se escolhe o que
 * exibir e com que palavras, nunca se soma dinheiro.
 */
export type BreakdownStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'NOT_RECEIVED';

export interface BreakdownLike {
  start: string;
  end: string;
  status: BreakdownStatus;
  totalCents: number;
  paidOn: string | null;
  carriedCents: number;
  ownCents: number;
  paidInStart: string | null;
  paidInEnd: string | null;
  differenceCents?: number | null;
  /** O valor marcado como pago; nulo sem marca própria, ausente num back anterior. */
  paidAmountCents?: number | null;
}

export interface BreakdownChip {
  tone: StatusChipTone;
  label: string;
}

export interface BreakdownView {
  range: string;
  chip: BreakdownChip;
  /** O valor da linha: o que foi pago, o total do que está em aberto, ou o próprio dele quando outro período o pagou. */
  amount: string;
  negative: boolean;
  carried: string | null;
  paidIn: string | null;
  /** O que chegou depois do repasse: ainda falta, ou não foi descontado. */
  later: string | null;
}

/** Repassado antes de terminar, e o que chegou depois ainda falta. */
export const PAID_IN_PART: BreakdownChip = { tone: 'blue', label: 'Pago em parte' };

/** "falta R$ 80,00": a diferença do back, ao lado do que já foi pago. */
export function missingLine(differenceCents: number | null | undefined): string | null {
  return differenceCents && differenceCents > 0 ? `falta ${formatBRL(differenceCents)}` : null;
}

/** "Entrou depois: menos R$ 80,00": mostrado à parte, nunca somado nem levado adiante. */
export function laterLine(differenceCents: number | null | undefined): string | null {
  return (differenceCents ?? 0) < 0 ? `Entrou depois: menos ${formatBRL(-differenceCents!)}` : null;
}

/**
 * O chip do período: "Pago em dd/mm", "A receber" (o período ainda está correndo),
 * "Pendente" (encerrado e sem repasse) ou "Sem aluguel" (nada recebido nele).
 */
export function breakdownChip(
  p: Pick<BreakdownLike, 'status' | 'paidOn' | 'end'>,
  today: string,
): BreakdownChip {
  if (p.status === 'PAID') {
    return { tone: 'green', label: p.paidOn ? `Pago em ${dayMonth(p.paidOn)}` : 'Pago' };
  }
  if (p.status === 'PARTIAL') return PAID_IN_PART;
  if (p.status === 'NOT_RECEIVED') return { tone: 'neutral', label: 'Sem aluguel' };
  return p.end >= today.slice(0, 10)
    ? { tone: 'blue', label: 'A receber' }
    : { tone: 'amber', label: 'Pendente' };
}

/** "inclui R$ 120,00 de períodos anteriores"; nada quando não veio nada de antes. */
export function carriedLine(carriedCents: number): string | null {
  return carriedCents !== 0 ? `inclui ${formatBRL(carriedCents)} de períodos anteriores` : null;
}

/** "repassado junto com 08/12 a 14/12": o período posterior cuja marca pagou este. */
export function paidInLine(p: Pick<BreakdownLike, 'paidInStart' | 'paidInEnd'>): string | null {
  if (!p.paidInStart || !p.paidInEnd) return null;
  return `repassado junto com ${periodRange({ start: p.paidInStart, end: p.paidInEnd })}`;
}

export function breakdownView(p: BreakdownLike, today: string): BreakdownView {
  const paidIn = paidInLine(p);
  const cents = paidIn ? p.ownCents : (p.paidAmountCents ?? p.totalCents);
  // Sem o valor pago, "falta" ao lado do total que já a inclui diria outra conta.
  const missing = p.paidAmountCents == null ? null : missingLine(p.differenceCents);
  return {
    range: periodRange(p),
    chip: breakdownChip(p, today),
    amount: formatBRL(cents),
    negative: cents < 0,
    carried: paidIn ? null : carriedLine(p.carriedCents),
    paidIn,
    later: missing ?? laterLine(p.differenceCents),
  };
}

/**
 * O corte do proprietário no extrato: só quando o carro passou para ele dentro do período
 * (antes do início não corta nada do período; nulo é sem corte).
 */
export function ownerSinceLine(
  ownerSince: string | null | undefined,
  period: { start: string; end: string },
): string | null {
  if (!ownerSince) return null;
  const day = ownerSince.slice(0, 10);
  if (day <= period.start || day > period.end) return null;
  return `Pagamentos antes de ${dayMonth(day)} (quando o carro passou para este proprietário) não entram no repasse`;
}
