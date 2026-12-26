import {
  BillingInvoiceLine,
  BillingSummary,
  ChargeLine,
  ChargeLineKind,
  DiscountDetail,
} from '../../types/billing.types';
import { showsAsUnlimited } from '../../utils/plan-limits';
import { bonusDay } from '../../utils/vehicle-bonus';
import { formatFullDate, parseServerTime } from '../../utils/server-time';
import { displayPlanName, formatCents } from './billing-format';

/**
 * "O que você paga" (FEAT-0598): as linhas que o servidor manda (`whatYouPay`, FEAT-0593) viram
 * texto de tela aqui. Funções puras, sem estado: a página e o card leem as mesmas contas.
 */

/** Extras pagos: consulta de multas automática (mensal/quinzenal/semanal) e avulsa. */
const EXTRA_KINDS: ReadonlySet<ChargeLineKind> = new Set([
  'FINES_FREQUENCY_MONTHLY',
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
  /** O `totalCents` do servidor em reais, "A confirmar", ou nulo quando não há próxima cobrança. */
  amount: string | null;
  /** "Próxima cobrança · 10/01/2027" ou "O plano não renova · termina em 10/01/2027". */
  label: string;
  /** O Stripe não soube dizer o total: a tela não arrisca um número. */
  pending: boolean;
}

/** Substantivos de cada extra, no singular e no plural: o card e a folha da fatura falam igual. */
export const KIND_NOUNS: Readonly<Record<string, [string, string]>> = {
  FINES_FREQUENCY_MONTHLY: ['carro conferido', 'carros conferidos'],
  FINES_FREQUENCY_BIWEEKLY: ['carro conferido', 'carros conferidos'],
  FINES_FREQUENCY_WEEKLY: ['carro conferido', 'carros conferidos'],
  FINES_MANUAL_LOOKUP: ['consulta', 'consultas'],
};

/** "10 carros conferidos", "1 consulta", "3 unidades": a quantidade com o nome do tipo. */
export function quantityOf(
  kind: string,
  quantity: number,
  [one, many]: readonly [string, string] = KIND_NOUNS[kind] ?? ['unidade', 'unidades'],
): string {
  return `${quantity} ${quantity === 1 ? one : many}`;
}

function times(
  kind: string,
  quantity: number | null,
  unitCents: number | null,
  noun?: readonly [string, string],
): string | null {
  if (quantity == null) return null;
  const what = quantityOf(kind, quantity, noun);
  return unitCents != null ? `${what} × ${formatCents(unitCents)}` : what;
}

/** "R$ 10,00" ou "− R$ 10,00": o valor com o sinal do desconto. */
export function signedCents(cents: number): string {
  return cents < 0 ? `− ${formatCents(-cents)}` : formatCents(cents);
}

const PERCENT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/**
 * "Cupom INDICA10 · 10% no plano · 2 de 3 meses" (canvas "O que você paga", FEAT-0610). Cada parte
 * some quando o campo falta: sem código fica "Cupom"; valor fixo no lugar do percentual; cupom de
 * uma vez diz "uma vez"; sem os dois campos de meses (o backend manda assim para duration=forever)
 * diz "para sempre"; já gasto (0 restante) a parte dos meses não aparece.
 * Sem código nem valor e sem meses, nulo: a linha fica como antes.
 */
export function couponSub(detail: DiscountDetail | null | undefined): string | null {
  if (!detail) return null;
  const { couponCode, percentOff, amountOffCents, durationInMonths, monthsRemaining } = detail;
  const value =
    percentOff != null
      ? `${PERCENT.format(percentOff)}% no plano`
      : amountOffCents != null
        ? `${formatCents(amountOffCents)} no plano`
        : null;
  let months: string | null = null;
  if (monthsRemaining === 0) {
    // Cupom já gasto: o detalhe vem da última fatura e a linha vem da prévia, então "0 de 3
    // meses" ou "uma vez" mentiria sobre a próxima cobrança. Some a parte.
    months = null;
  } else if (durationInMonths != null) {
    const unit = durationInMonths === 1 ? 'mês' : 'meses';
    months =
      monthsRemaining != null
        ? `${monthsRemaining} de ${durationInMonths} ${unit}`
        : `${durationInMonths} ${unit}`;
  } else if (monthsRemaining != null) {
    months = 'uma vez';
  } else if (couponCode || value) {
    // Os dois campos nulos são o cupom "forever" (decisão do dono, 14/12/2026); sem código nem
    // valor não há cupom conhecido para dizer "para sempre".
    months = 'para sempre';
  }
  if (!couponCode && !value && !months) return null;
  return [couponCode ? `Cupom ${couponCode}` : 'Cupom', value, months]
    .filter((part) => part != null)
    .join(' · ');
}

/** O nome das mesmas coisas em cada visual. */
export interface ChargeWords {
  readonly vehicle: readonly [string, string];
  readonly lookups: string;
  readonly lookup: readonly [string, string];
}

const CLASSIC_WORDS: ChargeWords = {
  vehicle: ['veículo', 'veículos'],
  lookups: 'Consultas avulsas',
  lookup: ['consulta', 'consultas'],
};

/** O visual novo fala como os cartões do topo: carros e buscas. */
export const NEXT_WORDS: ChargeWords = {
  vehicle: ['carro', 'carros'],
  lookups: 'Buscas de multas',
  lookup: ['busca', 'buscas'],
};

function rowOf(line: ChargeLine, sum: BillingSummary, words: ChargeWords): ChargeRow {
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
        // O teto do Enterprise é uma trava interna: nunca aparece.
        sub: showsAsUnlimited(sum.plan?.name, limit)
          ? cycle.charAt(0).toUpperCase() + cycle.slice(1)
          : `${limit} ${words.vehicle[1]} · ${cycle}`,
      };
    }
    case 'VEHICLE_BONUS': {
      const until = bonusDay(sum.usage?.bonusEndsAt ?? null);
      const n = line.quantity;
      return {
        ...base,
        title:
          n != null
            ? `Bônus de ${n} ${words.vehicle[n === 1 ? 0 : 1]}`
            : line.label || `Bônus de ${words.vehicle[1]}`,
        sub: until ? `Até ${until}` : null,
        amount: line.amountCents === 0 ? 'Grátis' : base.amount,
        tone: line.amountCents === 0 ? 'free' : null,
      };
    }
    case 'FINES_FREQUENCY_MONTHLY':
    case 'FINES_FREQUENCY_BIWEEKLY':
    case 'FINES_FREQUENCY_WEEKLY':
      return {
        ...base,
        title: `Multas automáticas · ${fineFrequencyName(line.kind)}`,
        sub: times(line.kind, line.quantity, line.unitCents),
        link: '/multas',
      };
    case 'FINES_MANUAL_LOOKUP':
      return {
        ...base,
        title: words.lookups,
        sub: times(line.kind, line.quantity, line.unitCents, words.lookup),
        link: '/multas',
      };
    case 'DISCOUNT':
      return {
        ...base,
        title: line.label || 'Desconto',
        sub: couponSub(line.discount),
        tone: 'credit',
      };
    default:
      return { ...base, title: line.label || 'Outros ajustes' };
  }
}

export function chargeRows(sum: BillingSummary | null, words = CLASSIC_WORDS): ChargeRow[] {
  const lines = sum?.whatYouPay?.lines ?? [];
  return sum ? lines.map((line) => rowOf(line, sum, words)) : [];
}

/** O servidor disse que não há próxima cobrança: o topo não cai no preço do plano. */
export function noNextCharge(sum: BillingSummary | null): boolean {
  const detail = sum?.whatYouPay;
  return !!detail && detail.totalCents == null && detail.totalReason === 'NO_NEXT_CHARGE';
}

const OWING_STATES: ReadonlySet<string> = new Set(['PAST_DUE', 'BLOCKED']);

/**
 * O total ficou nulo porque o Stripe não soube dizer, e não porque não há cobrança: assinatura em
 * dia, sem cancelamento, com extra na conta (ou o servidor disse `PREVIEW_FAILED`). Só aqui a tela
 * diz "A confirmar", no card e no topo: o preço do plano sozinho esconderia o extra.
 */
export function totalPending(sum: BillingSummary | null): boolean {
  const detail = sum?.whatYouPay;
  if (!sum || !detail || detail.totalCents != null) return false;
  if (sum.state !== 'ACTIVE' || sum.cancelAtPeriodEnd) return false;
  if (detail.totalReason === 'NO_NEXT_CHARGE') return false;
  return (
    detail.totalReason === 'PREVIEW_FAILED' || detail.lines.some((l) => EXTRA_KINDS.has(l.kind))
  );
}

/**
 * A linha de total do card, por estado (nulo = sem linha):
 * - devendo (PAST_DUE/BLOCKED): sem linha, o topo já mostra o valor "em aberto";
 * - cancelando: "O plano não renova · termina em …" (uma busca já feita ainda pode ser cobrada);
 * - o servidor diz NO_NEXT_CHARGE sem cancelamento: "Sem próxima cobrança · termina em …";
 * - total do servidor: o número;
 * - total nulo com extra (ou PREVIEW_FAILED): "A confirmar";
 * - em dia, total nulo, sem extra: o preço do plano, o mesmo número do topo.
 */
export function chargeTotal(sum: BillingSummary | null): ChargeTotal | null {
  const detail = sum?.whatYouPay;
  if (!sum || !detail || !detail.lines.length) return null;
  if (OWING_STATES.has(sum.state)) return null;
  const at = formatFullDate(parseServerTime(sum.currentPeriodEnd ?? null));
  if (
    sum.cancelAtPeriodEnd ||
    (detail.totalCents == null && detail.totalReason === 'NO_NEXT_CHARGE')
  ) {
    const what = sum.cancelAtPeriodEnd ? 'O plano não renova' : 'Sem próxima cobrança';
    const label = at ? `${what} · termina em ${at}` : what;
    return { amount: null, label, pending: false };
  }
  const label = at ? `Próxima cobrança · ${at}` : 'Próxima cobrança';
  if (detail.totalCents != null)
    return { amount: formatCents(detail.totalCents), label, pending: false };
  if (totalPending(sum)) return { amount: 'A confirmar', label, pending: true };
  if (sum.state !== 'ACTIVE') return null;
  const price = sum.plan?.price;
  return price != null && price > 0
    ? { amount: formatCents(Math.round(price * 100)), label, pending: false }
    : null;
}

/**
 * "Plano <valor> + extras <soma dos extras> − desconto <valor>", dos `amountCents` das linhas:
 * a conta do valor grande do topo. `null`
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

/**
 * As buscas de multas num cartão só: a soma das linhas do servidor e a conta por veículo ("3 buscas
 * de R$ 5,36"). Com o total na mão elas já estão na próxima cobrança; sem ele, quando entram fica a
 * confirmar. `null` quando o servidor não disse nada das buscas: sem próxima cobrança ele não as
 * manda, e zero seria inventado.
 */
export function finesFact(sum: BillingSummary | null): { cents: number; text: string } | null {
  const detail = sum?.whatYouPay;
  if (!detail) return null;
  const known = detail.totalCents != null;
  const lines = detail.lines.filter((line) => EXTRA_KINDS.has(line.kind));
  if (!lines.length) return known ? { cents: 0, text: 'Nenhuma busca para cobrar' } : null;
  const cents = lines.reduce((total, line) => total + line.amountCents, 0);
  const count = lines.reduce((total, line) => total + (line.quantity ?? 0), 0);
  const unit = lines.every((line) => line.unitCents === lines[0].unitCents)
    ? lines[0].unitCents
    : null;
  const what = count ? `${count} ${count === 1 ? 'busca' : 'buscas'}` : 'Buscas do mês';
  const each = count && unit != null ? ` de ${formatCents(unit)}` : '';
  return { cents, text: `${what}${each}, ${known ? 'já na próxima cobrança' : 'a confirmar'}` };
}

/** Há linha que os cartões do topo não contam: desconto, bônus, ajuste, dois tipos de busca ou total a confirmar. */
export function listAddsToCards(sum: BillingSummary | null): boolean {
  const lines = sum?.whatYouPay?.lines ?? [];
  const fines = lines.filter((line) => EXTRA_KINDS.has(line.kind)).length;
  const others = lines.filter((line) => line.kind !== 'PLAN' && !EXTRA_KINDS.has(line.kind)).length;
  return others > 0 || fines > 1 || totalPending(sum);
}

/** Nome da frequência da linha de multas automáticas. */
function fineFrequencyName(kind: ChargeLineKind): string {
  if (kind === 'FINES_FREQUENCY_WEEKLY') return 'Semanal';
  return kind === 'FINES_FREQUENCY_MONTHLY' ? 'Mensal' : 'Quinzenal';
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
      case 'FINES_FREQUENCY_MONTHLY':
        return 'multas mensal';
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
