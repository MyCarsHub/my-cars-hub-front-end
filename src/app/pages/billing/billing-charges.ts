import {
  BillingInvoiceLine,
  BillingSummary,
  ChargeLine,
  ChargeLineKind,
} from '../../types/billing.types';
import { bonusDay } from '../../utils/vehicle-bonus';
import { formatFullDate, parseServerTime } from '../../utils/server-time';
import { displayPlanName, formatCents } from './billing-format';

/**
 * "O que você paga" (FEAT-0598): as linhas que o servidor manda (`whatYouPay`, FEAT-0593) viram
 * texto de tela aqui. Funções puras, sem estado: a página e o card leem as mesmas contas.
 */

/** Extras pagos: consulta de multas automática (quinzenal/semanal) e avulsa. */
const EXTRA_KINDS: ReadonlySet<ChargeLineKind> = new Set([
  'FINES_FREQUENCY_BIWEEKLY',
  'FINES_FREQUENCY_WEEKLY',
  'FINES_MANUAL_LOOKUP',
]);

export interface ChargeRow {
  kind: ChargeLineKind;
  title: string;
  sub: string | null;
  /** "R$ 100,00", "Grátis" ou "− R$ 10,00". */
  amount: string;
  tone: 'free' | 'credit' | null;
  /** As linhas de multas levam à página Multas. */
  link: string | null;
}

export interface ChargeTotal {
  /** "R$ 133,50" ou "A confirmar". */
  amount: string;
  /** "Próxima cobrança · 10/01/2027" (sem data, só o rótulo). */
  label: string;
  /** O Stripe não soube dizer o total: a tela não arrisca um número. */
  pending: boolean;
}

function times(
  quantity: number | null,
  unitCents: number | null,
  noun: [string, string],
): string | null {
  if (quantity == null) return null;
  const what = `${quantity} ${quantity === 1 ? noun[0] : noun[1]}`;
  return unitCents != null ? `${what} × ${formatCents(unitCents)}` : what;
}

/** "R$ 10,00" ou "− R$ 10,00": o valor com o sinal do desconto. */
export function signedCents(cents: number): string {
  return cents < 0 ? `− ${formatCents(-cents)}` : formatCents(cents);
}

function rowOf(line: ChargeLine, sum: BillingSummary): ChargeRow {
  const base = {
    kind: line.kind,
    sub: null,
    tone: null,
    link: null,
    amount: signedCents(line.amountCents),
  };
  switch (line.kind) {
    case 'PLAN': {
      const name = displayPlanName(line.label ?? sum.plan?.name ?? null);
      const cycle = sum.plan?.period === 'YEARLY' ? 'anual' : 'mensal';
      const limit = sum.usage?.vehicleLimit ?? sum.plan?.vehicleLimit ?? null;
      return {
        ...base,
        title: name ? `Plano ${name}` : 'Plano',
        sub:
          limit != null
            ? `${limit} veículos · ${cycle}`
            : cycle.charAt(0).toUpperCase() + cycle.slice(1),
      };
    }
    case 'VEHICLE_BONUS': {
      const until = bonusDay(sum.usage?.bonusEndsAt ?? null);
      const n = line.quantity ?? 0;
      return {
        ...base,
        title: `Bônus de ${n} ${n === 1 ? 'veículo' : 'veículos'}`,
        sub: until ? `Até ${until}` : null,
        amount: line.amountCents === 0 ? 'Grátis' : base.amount,
        tone: line.amountCents === 0 ? 'free' : null,
      };
    }
    case 'FINES_FREQUENCY_BIWEEKLY':
    case 'FINES_FREQUENCY_WEEKLY':
      return {
        ...base,
        title: `Multas automáticas · ${line.kind === 'FINES_FREQUENCY_WEEKLY' ? 'Semanal' : 'Quinzenal'}`,
        sub: times(line.quantity, line.unitCents, ['carro conferido', 'carros conferidos']),
        link: '/multas',
      };
    case 'FINES_MANUAL_LOOKUP':
      return {
        ...base,
        title: 'Consultas avulsas',
        sub: times(line.quantity, line.unitCents, ['consulta', 'consultas']),
        link: '/multas',
      };
    case 'DISCOUNT':
      return { ...base, title: line.label || 'Desconto', tone: 'credit' };
    default:
      return { ...base, title: line.label || 'Outros ajustes' };
  }
}

export function chargeRows(sum: BillingSummary | null): ChargeRow[] {
  const lines = sum?.whatYouPay?.lines ?? [];
  return sum ? lines.map((line) => rowOf(line, sum)) : [];
}

/** Total da próxima cobrança, ou "A confirmar" quando o servidor não soube dizer. */
export function chargeTotal(sum: BillingSummary | null): ChargeTotal | null {
  const detail = sum?.whatYouPay;
  if (!detail || !detail.lines.length) return null;
  const at = formatFullDate(parseServerTime(sum?.currentPeriodEnd ?? null));
  const label = at ? `Próxima cobrança · ${at}` : 'Próxima cobrança';
  if (detail.totalCents == null) return { amount: 'A confirmar', label, pending: true };
  return { amount: formatCents(detail.totalCents), label, pending: false };
}

/**
 * Há extra na conta e o total não veio: o preço do plano sozinho esconderia o extra, então o topo
 * da página não mostra valor nenhum.
 */
export function hasUnpricedExtras(sum: BillingSummary | null): boolean {
  const detail = sum?.whatYouPay;
  return !!detail && detail.totalCents == null && detail.lines.some((l) => EXTRA_KINDS.has(l.kind));
}

/**
 * "Plano R$ 100,00 + extras R$ 43,50 − desconto R$ 10,00": a conta do valor grande do topo. `null`
 * quando a cobrança é só o plano (nada a explicar) ou quando o total não veio.
 */
export function heroBreakdown(sum: BillingSummary | null): string | null {
  const detail = sum?.whatYouPay;
  if (!detail || detail.totalCents == null) return null;
  let plan = 0;
  let extras = 0;
  let credit = 0;
  let other = 0;
  for (const line of detail.lines) {
    if (line.kind === 'PLAN') plan += line.amountCents;
    else if (EXTRA_KINDS.has(line.kind)) extras += line.amountCents;
    else if (line.amountCents < 0) credit += -line.amountCents;
    else other += line.amountCents;
  }
  if (!extras && !credit && !other) return null;
  const parts = [`Plano ${formatCents(plan)}`];
  if (extras) parts.push(`+ extras ${formatCents(extras)}`);
  if (other) parts.push(`+ ajustes ${formatCents(other)}`);
  if (credit) parts.push(`− desconto ${formatCents(credit)}`);
  return parts.join(' ');
}

/** "Plano + multas quinzenal + 1 avulsa": a coluna Itens da tabela de faturas. */
export function invoiceItemsSummary(
  lines: readonly BillingInvoiceLine[] | undefined,
): string | null {
  if (!lines?.length) return null;
  const names = lines.map((line) => {
    switch (line.kind) {
      case 'PLAN':
        return 'plano';
      case 'FINES_FREQUENCY_BIWEEKLY':
        return 'multas quinzenal';
      case 'FINES_FREQUENCY_WEEKLY':
        return 'multas semanal';
      case 'FINES_MANUAL_LOOKUP': {
        const n = line.quantity ?? 1;
        return `${n} ${n === 1 ? 'avulsa' : 'avulsas'}`;
      }
      default:
        return line.amountCents < 0 ? 'desconto' : 'outros';
    }
  });
  const text = names.join(' + ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
