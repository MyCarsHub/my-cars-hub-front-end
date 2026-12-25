import type {
  BillingState,
  BillingSummary,
  SubscriptionResponse,
} from '../../../types/billing.types';
import { showsAsUnlimited } from '../../../utils/plan-limits';
import {
  formatDayMonth,
  formatFullDate,
  formatTime,
  parseServerTime,
} from '../../../utils/server-time';
import { formatCents } from '../billing-format';

/**
 * O bloco do topo da Assinatura no visual novo (prancha AssinaturaTela): o cartão do plano, a frase
 * do momento, as vagas e o que fazer agora. Função pura: a página entrega o que já calculou e daqui
 * sai o texto de cada situação. Nenhuma conta de cobrança é feita aqui.
 */

export type StageActionKind =
  'plans' | 'invoice' | 'pay' | 'card' | 'reactivate' | 'receipt' | 'help' | 'retry';

export interface StageAction {
  readonly kind: StageActionKind;
  readonly label: string;
  readonly disabled: boolean;
  readonly testId: string;
}

export type SeatDot = 'on' | 'off' | 'bonus';

export interface StageSeats {
  /** "12 de 25 carros + 5 bônus". */
  readonly used: string;
  /** "13 vagas livres"; vazio no plano sem limite à vista. */
  readonly free: string;
  /** "Bônus até 31/03/2027". */
  readonly until: string | null;
  readonly dots: readonly SeatDot[];
  /** Frota grande: bolinhas menores, na mesma largura. */
  readonly dense: boolean;
}

export interface StageMoney {
  readonly reais: string;
  readonly cents: string;
}

export interface StageView {
  readonly tone: 'brand' | 'owe' | 'paused' | 'ending';
  readonly state: BillingState;
  readonly plan: string;
  /** As duas linhas no canto do cartão do plano. */
  readonly status: readonly [string, string];
  readonly title: string;
  readonly amount: StageMoney | null;
  readonly text: string;
  readonly seats: StageSeats | null;
  readonly actions: readonly StageAction[];
  /** Por que os botões estão desligados. */
  readonly note: string | null;
}

export interface StageUsage {
  readonly vehicles: number;
  readonly limit: number;
  readonly bonus?: number;
  readonly bonusUntil?: string | null;
}

export interface StageFacts {
  /** O resumo não foi lido: nada do que falta aqui é prova de ausência. */
  readonly unread: boolean;
  readonly state: BillingState;
  readonly summary: BillingSummary | null;
  readonly subscription: SubscriptionResponse | null;
  readonly plan: string;
  /** "Visa final 4242". */
  readonly card: string | null;
  readonly amount: StageMoney | null;
  readonly usage: StageUsage | null;
  readonly periodEnd: Date | null;
  /** O dia da próxima cobrança; nulo quando não há cobrança marcada. */
  readonly chargeAt: Date | null;
  readonly graceEnd: Date | null;
  readonly trialEnd: Date | null;
  readonly trialDays: number;
  /** "Em 10/01 você passa para o Starter mensal." */
  readonly scheduled: string | null;
  readonly paid: {
    readonly planName: string;
    readonly until: string;
    readonly at: string;
    readonly viaPix: boolean;
    readonly receiptUrl: string | null;
  } | null;
  readonly partner: {
    readonly planName: string;
    readonly ends: string | null;
    readonly usage: StageUsage | null;
  } | null;
  readonly canManage: boolean;
  readonly canPay: boolean;
  readonly canUpdateCard: boolean;
  readonly canReactivate: boolean;
  readonly hasLastInvoice: boolean;
  readonly cardBusy: boolean;
  readonly busy: boolean;
}

/** Acima disto as bolinhas viram textura: só o número conta. */
const MAX_DOTS = 104;
/** A partir daqui cabe o dobro por linha. */
const DENSE_DOTS = 39;

type Moment = Pick<StageView, 'tone' | 'plan' | 'status' | 'title' | 'text'> &
  Partial<Pick<StageView, 'amount' | 'seats' | 'actions' | 'note'>>;

export function stageView(f: StageFacts): StageView {
  return { state: f.state, amount: null, seats: null, actions: [], note: null, ...momentOf(f) };
}

function momentOf(f: StageFacts): Moment {
  if (f.partner) return partnerMoment(f.partner);
  if (f.unread) return unreadMoment(f);
  switch (f.state) {
    case 'PAST_DUE':
      return owingMoment(f);
    case 'BLOCKED':
      return pausedMoment(f);
    case 'ACTIVE':
      // O fim marcado vence o "pago agora": é nele que mora o Reativar.
      if (isEnding(f.summary, f.subscription)) return endingMoment(f);
      return f.paid ? paidMoment(f, f.paid) : activeMoment(f);
    case 'TRIALING':
      return trialMoment(f);
    case 'TRIAL_EXPIRED':
      return {
        tone: 'paused',
        plan: f.plan || 'Teste',
        status: ['Encerrado', f.trialEnd ? `em ${formatFullDate(f.trialEnd)}` : ''],
        title: 'Seu teste terminou.',
        text: 'Carros, motoristas e cobranças continuam salvos. Escolha um plano para voltar.',
      };
    case 'CANCELED':
      return {
        tone: 'paused',
        plan: f.plan || 'Sem plano',
        status: ['Encerrada', f.periodEnd ? `em ${formatFullDate(f.periodEnd)}` : ''],
        title: 'A assinatura foi encerrada.',
        text: 'Seus dados continuam salvos. Escolha um plano para voltar.',
      };
    default:
      return {
        tone: 'brand',
        plan: f.plan || 'Sem plano',
        status: ['', ''],
        title: 'Escolha um plano.',
        text: 'Assine para cadastrar seus carros e motoristas.',
      };
  }
}

/** Cancelamento marcado: o acesso vai até o fim do período e não há outra cobrança. */
export function isEnding(
  summary: BillingSummary | null,
  subscription: SubscriptionResponse | null,
): boolean {
  return !!(summary?.cancelAtPeriodEnd || subscription?.cancelAtPeriodEnd);
}

/**
 * A assinatura é da Stripe e a Stripe não respondeu: cartão e faturas vêm vazios sem que isso queira
 * dizer que não existem. Fora da Stripe o vazio é um fato.
 */
export function providerUnread(
  summary: BillingSummary | null,
  subscription: SubscriptionResponse | null,
): boolean {
  return (
    summary?.providerDetailsAvailable === false && !!subscription?.externalId?.startsWith('sub_')
  );
}

function unreadMoment(f: StageFacts): Moment {
  return {
    tone: 'paused',
    plan: f.plan || 'Assinatura',
    status: ['', ''],
    title: 'Não conseguimos ler sua assinatura.',
    text: 'Pode ser a conexão. Tente de novo em instantes.',
    actions: [
      action('retry', 'Tentar de novo', 'hero-retry'),
      action('help', 'Falar com a gente', 'hero-help'),
    ],
  };
}

function activeMoment(f: StageFacts): Moment {
  const when = f.chargeAt ? `em ${formatDayMonth(f.chargeAt)}` : null;
  const charge = when && (f.card ? `${when}, no ${f.card}` : when);
  const base = {
    tone: 'brand' as const,
    plan: f.plan || 'Assinatura',
    seats: seatsOf(f.usage, f.plan),
    actions: f.canManage
      ? [action('plans', 'Mudar de plano', 'hero-plans'), ...lastInvoice(f)]
      : [],
  };
  const coupon = f.scheduled ? null : couponOf(f.summary);
  if (coupon && f.amount && charge) {
    return {
      ...base,
      status: [coupon.name, coupon.off],
      title: coupon.title,
      amount: f.amount,
      text: `Cobrança ${charge}.${coupon.after}`,
    };
  }
  return {
    ...base,
    status: ['Em dia', f.chargeAt ? `até ${formatFullDate(f.chargeAt)}` : ''],
    title: 'Tudo em dia.',
    text: f.scheduled ?? (charge ? `Próxima cobrança ${charge}.` : 'Seu plano está ativo.'),
  };
}

function endingMoment(f: StageFacts): Moment {
  const undo = f.canReactivate
    ? [action('reactivate', 'Reativar assinatura', 'hero-reactivate', f.busy)]
    : [];
  return {
    tone: 'ending',
    plan: f.plan || 'Assinatura',
    status: ['Acesso até', formatFullDate(f.periodEnd)],
    title: f.periodEnd ? `Termina em ${formatDayMonth(f.periodEnd)}.` : 'Cancelamento marcado.',
    text: 'Não haverá nova cobrança. Seus dados ficam guardados.',
    seats: seatsOf(f.usage, f.plan),
    actions: f.canManage ? [...undo, ...lastInvoice(f)] : [],
  };
}

function owingMoment(f: StageFacts): Moment {
  const since = parseServerTime(f.summary?.pastDueSince ?? f.summary?.lastFailure?.at);
  return {
    tone: 'owe',
    plan: f.plan || 'Assinatura',
    status: ['Em aberto', since ? `desde ${formatFullDate(since)}` : ''],
    title: 'O cartão foi recusado.',
    amount: f.amount,
    text: f.graceEnd
      ? `O acesso continua até ${dayAndHour(f.graceEnd)}. Depois disso, pausa até o pagamento.`
      : 'Pague para manter o acesso.',
    ...payActions(f),
  };
}

function pausedMoment(f: StageFacts): Moment {
  return {
    tone: 'paused',
    plan: f.plan || 'Assinatura',
    status: ['Pausado', f.graceEnd ? `desde ${dayAndHour(f.graceEnd)}` : ''],
    title: 'Seu acesso está pausado.',
    amount: f.amount,
    text: 'Carros, motoristas e cobranças continuam salvos. Pague e liberamos na hora.',
    ...payActions(f),
  };
}

/** "29/12 às 09:00": o prazo acaba numa hora, não no fim do dia. */
function dayAndHour(at: Date): string {
  return `${formatDayMonth(at)} às ${formatTime(at)}`;
}

/** O suporte vê os MESMOS botões, desligados, e uma linha dizendo por quê. */
function payActions(f: StageFacts): Pick<Moment, 'actions' | 'note'> {
  if (!f.canManage) {
    return {
      actions: [
        action('pay', 'Pagar agora', 'hero-pay', true),
        action('card', 'Trocar cartão', 'hero-card', true),
      ],
      note: 'Só o dono da empresa pode pagar.',
    };
  }
  const pay = f.canPay ? [action('pay', 'Pagar agora', 'hero-pay')] : [];
  const card = f.canUpdateCard
    ? [action('card', f.cardBusy ? 'Abrindo…' : 'Trocar cartão', 'hero-card', f.cardBusy)]
    : [];
  return { actions: [...pay, ...card] };
}

function trialMoment(f: StageFacts): Moment {
  const base = { tone: 'brand' as const, plan: 'Teste', seats: seatsOf(f.usage, 'TRIAL') };
  if (!f.trialEnd) {
    return {
      ...base,
      status: ['Em teste', ''],
      title: 'Você está no período de teste.',
      text: 'Escolha um plano para continuar depois do teste.',
    };
  }
  const days = f.trialDays;
  const left = days === 1 ? 'Falta 1 dia de teste.' : `Faltam ${days} dias de teste.`;
  return {
    ...base,
    status: ['Termina', `em ${formatFullDate(f.trialEnd)}`],
    title: days < 1 ? 'Seu teste termina hoje.' : left,
    text: `Escolha um plano para continuar depois do dia ${formatDayMonth(f.trialEnd)}.`,
  };
}

function paidMoment(f: StageFacts, paid: NonNullable<StageFacts['paid']>): Moment {
  return {
    tone: 'brand',
    plan: f.plan || 'Assinatura',
    status: [paid.viaPix ? 'Pago via Pix' : 'Pago', `em ${paid.at}`],
    title: 'Pagamento confirmado.',
    amount: f.amount,
    text: `Plano ${paid.planName} em dia até ${paid.until}. O recibo também foi para o seu e-mail.`,
    seats: seatsOf(f.usage, f.plan),
    actions: paid.receiptUrl ? [action('receipt', 'Ver recibo', 'hero-receipt')] : [],
  };
}

/** Plano parceiro: sem pagar nem trocar. Quem muda é o MyCarsHub; removido, a escolha abre embaixo. */
function partnerMoment(p: NonNullable<StageFacts['partner']>): Moment {
  const base = { plan: p.planName, seats: seatsOf(p.usage, p.planName) };
  if (p.ends) {
    return {
      ...base,
      tone: 'ending',
      status: ['Plano', 'parceiro'],
      title: `${p.ends.split(' — ')[0]}.`,
      text: 'Escolha um plano. Depois disso, o acesso fica bloqueado até a assinatura.',
    };
  }
  return {
    ...base,
    tone: 'brand',
    status: ['Plano', 'parceiro'],
    title: 'Grátis, sem cobrança.',
    text: 'Para mudar de plano, fale com o MyCarsHub.',
    actions: [action('help', 'Falar com o MyCarsHub', 'partner-contact-link')],
  };
}

function lastInvoice(f: StageFacts): StageAction[] {
  return f.hasLastInvoice ? [action('invoice', 'Ver última fatura', 'hero-last-invoice')] : [];
}

function action(
  kind: StageActionKind,
  label: string,
  testId: string,
  disabled = false,
): StageAction {
  return { kind, label, testId, disabled };
}

/** O teto interno do Enterprise nunca aparece: ali só o que está em uso. */
function seatsOf(usage: StageUsage | null, plan: string): StageSeats | null {
  if (!usage) return null;
  const { vehicles, limit } = usage;
  if (showsAsUnlimited(plan, limit)) {
    const used = `${vehicles} ${vehicles === 1 ? 'carro' : 'carros'}`;
    return { used, free: '', until: null, dots: [], dense: false };
  }
  const bonus = usage.bonus ?? 0;
  const total = limit + bonus;
  const free = Math.max(0, total - vehicles);
  const dot = (i: number): SeatDot => (i < vehicles ? 'on' : i < limit ? 'off' : 'bonus');
  return {
    used: `${vehicles} de ${limit} carros${bonus ? ` + ${bonus} bônus` : ''}`,
    free: free === 0 ? 'nenhuma vaga livre' : free === 1 ? '1 vaga livre' : `${free} vagas livres`,
    until: bonus && usage.bonusUntil ? `Bônus até ${usage.bonusUntil}` : null,
    dots: total > MAX_DOTS ? [] : Array.from({ length: total }, (_, i) => dot(i)),
    dense: total > DENSE_DOTS,
  };
}

/**
 * O cupom que a assinatura JÁ tem na próxima cobrança; nunca um que ela poderia usar, nem um já
 * gasto (o servidor manda o da última fatura). "Metade" só quando a cobrança inteira é a metade do
 * plano: com buscas na conta, o desconto é só no plano.
 */
function couponOf(
  sum: BillingSummary | null,
): { name: string; off: string; title: string; after: string } | null {
  const pays = sum?.whatYouPay;
  const detail = pays?.lines.find((l) => l.kind === 'DISCOUNT')?.discount;
  if (!sum || !pays || !detail || detail.monthsRemaining === 0) return null;
  const { percentOff, amountOffCents } = detail;
  let value: string;
  if (percentOff != null) value = `${String(percentOff).replace('.', ',')}%`;
  else if (amountOffCents != null) value = `${formatCents(amountOffCents)} de desconto`;
  else return null;
  const cents = Math.round((sum.plan?.price ?? 0) * 100);
  const half = cents > 0 && pays.totalCents != null && Math.abs(pays.totalCents * 2 - cents) <= 1;
  const per = sum.plan?.period === 'YEARLY' ? 'por ano' : 'por mês';
  return {
    name: detail.couponCode ?? 'Cupom',
    off: percentOff != null ? `${value} de desconto` : value,
    title: half ? 'Metade na próxima cobrança.' : `${value} no plano.`,
    after:
      detail.monthsRemaining === 1 && cents > 0 ? ` Depois, ${formatCents(cents)} ${per}.` : '',
  };
}
