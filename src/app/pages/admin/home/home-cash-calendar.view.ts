import type { CalendarEvent } from '../../../components/financial-calendar/financial-calendar';
import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import { formatBrl } from '../../../pipes/brl.pipe';
import type { CashCalendarEvent, CashCalendarKind } from '../../../types/admin-home.types';

/**
 * Regras puras do "Calendário financeiro" da Visão geral: o caixa da PLATAFORMA por dia. Três
 * tipos de linha, e o tipo só aparece no chip: pago pelo cliente, depósito do Stripe e custo.
 * Os totais do mês são os do servidor; aqui só se soma o dia escolhido.
 */

/** Depósito que soma: os demais (FAILED, CANCELED) aparecem, mas nunca entram no saldo. */
const COUNTED_PAYOUT = new Set(['PAID', 'IN_TRANSIT', 'PENDING']);

/** Ordem dentro do dia (a do desenho): depósito, pago pelo cliente, custo. */
const RANK: Record<CashCalendarKind, number> = { PAYOUT: 0, CUSTOMER_PAYMENT: 1, COST: 2 };

const WEEKDAY = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

export function isCountedPayout(e: CashCalendarEvent): boolean {
  return e.kind === 'PAYOUT' && COUNTED_PAYOUT.has(e.status ?? '');
}

/** Bolinha da grade: depósito e pago pelo cliente são entrada (verde), custo é saída (vermelha). */
export function toCalendarEvent(e: CashCalendarEvent): CalendarEvent {
  return { date: e.date, direction: e.kind === 'COST' ? 'OUT' : 'IN', amountCents: e.amountCents };
}

/** O que o ⋮ da linha oferece; o contrato não traz o id da empresa, então o pago pelo cliente fica sem. */
export type CashRowAction = 'stripe' | 'costs' | null;

export interface CashRow {
  readonly key: string;
  readonly title: string;
  readonly sub: string | null;
  readonly chip: string;
  readonly tone: StatusChipTone;
  /** `+ R$ 79,90` ou `− R$ 36,90`. */
  readonly amount: string;
  /** Valor em verde: só o que entra de fato (depósito que soma e pago pelo cliente). */
  readonly incoming: boolean;
  readonly action: CashRowAction;
}

function payoutChip(status: string | null): { chip: string; tone: StatusChipTone; sub: string } {
  switch (status) {
    case 'PAID':
      return { chip: 'Depositado', tone: 'green', sub: 'Caiu no seu banco' };
    case 'IN_TRANSIT':
    case 'PENDING':
      return { chip: 'A caminho', tone: 'blue', sub: 'Chega no seu banco neste dia' };
    case 'FAILED':
      return { chip: 'Falhou', tone: 'red', sub: 'Não caiu no seu banco' };
    case 'CANCELED':
      return { chip: 'Cancelado', tone: 'neutral', sub: 'Não caiu no seu banco' };
    default:
      return { chip: 'Depósito', tone: 'neutral', sub: 'Situação desconhecida no Stripe' };
  }
}

/** Uma linha da lista do dia. */
export function cashRow(e: CashCalendarEvent, index: number): CashRow {
  const key = `${e.kind}-${e.date}-${index}`;
  const money = formatBrl(Math.abs(e.amountCents));
  if (e.kind === 'COST') {
    return { key, title: e.label, sub: e.detail, chip: 'Custo', tone: 'neutral', amount: `− ${money}`, incoming: false, action: 'costs' };
  }
  if (e.kind === 'CUSTOMER_PAYMENT') {
    return {
      key,
      title: e.label,
      sub: e.detail,
      chip: 'Pago pelo cliente',
      tone: 'orange',
      amount: `+ ${money}`,
      incoming: true,
      action: null,
    };
  }
  const look = payoutChip(e.status);
  return {
    key,
    title: e.label,
    sub: e.detail ?? look.sub,
    chip: look.chip,
    tone: look.tone,
    amount: `+ ${money}`,
    incoming: isCountedPayout(e),
    action: 'stripe',
  };
}

/** As linhas de um dia, na ordem do desenho. */
export function dayRows(events: readonly CashCalendarEvent[], date: string): CashRow[] {
  return events
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.date === date)
    .sort((a, b) => RANK[a.e.kind] - RANK[b.e.kind] || a.i - b.i)
    .map(({ e, i }) => cashRow(e, i));
}

export interface CashDaySummary {
  /** `+ R$ 141,74` / `− R$ 36,90`: depósitos que somam menos custos. */
  readonly total: string;
  /** `Entra R$ X · Sai R$ Y` (só as partes que existem). */
  readonly line: string;
  /** `Pago pelos clientes no dia: R$ X (fora do saldo)`, ou nulo. */
  readonly paid: string | null;
}

/** Saldo do dia: só depósitos e custos; o pago pelo cliente fica numa linha à parte. */
export function daySummary(events: readonly CashCalendarEvent[], date: string): CashDaySummary {
  const day = events.filter((e) => e.date === date);
  const inCents = day.filter(isCountedPayout).reduce((s, e) => s + e.amountCents, 0);
  const outCents = day.filter((e) => e.kind === 'COST').reduce((s, e) => s + e.amountCents, 0);
  const paidCents = day.filter((e) => e.kind === 'CUSTOMER_PAYMENT').reduce((s, e) => s + e.amountCents, 0);
  const balance = inCents - outCents;
  const line: string[] = [];
  if (inCents) line.push(`Entra ${formatBrl(inCents)}`);
  if (outCents) line.push(`Sai ${formatBrl(outCents)}`);
  return {
    total: `${balance >= 0 ? '+' : '−'} ${formatBrl(Math.abs(balance))}`,
    line: line.join(' · '),
    paid: paidCents > 0 ? `Pago pelos clientes no dia: ${formatBrl(paidCents)} (fora do saldo)` : null,
  };
}

/** Nome acessível da célula: `Dia 3, 1 depósito, 1 pagamento de cliente, 1 custo`. */
export function describeCashDay(events: readonly CashCalendarEvent[], date: string, dayOfMonth: number): string {
  const day = events.filter((e) => e.date === date);
  const count = (k: CashCalendarKind) => day.filter((e) => e.kind === k).length;
  const parts = [`Dia ${dayOfMonth}`];
  const deposits = count('PAYOUT');
  const paid = count('CUSTOMER_PAYMENT');
  const costs = count('COST');
  if (deposits) parts.push(deposits === 1 ? '1 depósito' : `${deposits} depósitos`);
  if (paid) parts.push(paid === 1 ? '1 pagamento de cliente' : `${paid} pagamentos de clientes`);
  if (costs) parts.push(costs === 1 ? '1 custo' : `${costs} custos`);
  return parts.join(', ');
}

/** `2026-12-01` -> `Terça-feira, 01/12/2026`. */
export function cashDayTitle(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}/${y}`;
}
