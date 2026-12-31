import type { DriverPlan, DriverPlanSaleState, DriverPlanTrial } from '../../../types/driver-plan.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { httpsLink } from '../../../utils/https-link';
import { brl, daysBetween, ddmmyyyy, plural } from '../../driver-finance/driver-finance.calc';

export type PlanAct = 'trial' | 'subscribe' | 'reactivate' | 'pay' | 'card';

export interface PlanButton {
  readonly act: PlanAct;
  readonly label: string;
  /** For the bar at the foot of the phone, where a long label would cut the price beside it. */
  readonly short?: string;
}

/** The payment page is still open at the server: he goes on with it, in the trial or not. */
const GO_ON: PlanButton = { act: 'subscribe', label: 'Continuar pagamento', short: 'Continuar' };
const PENDING = 'O pagamento que você abriu ainda não foi confirmado. Se já pagou, não pague de novo.';

export interface PlanView {
  readonly chip: string | null;
  readonly text: string;
  readonly main: PlanButton | null;
  readonly other: PlanButton | null;
  /** Over the price in the bar of the phone. */
  readonly bar: string;
  /** He is trying it, or can: the fine lookup is not part of the trial. */
  readonly trial: boolean;
}

const NO_TRIAL: DriverPlanTrial = { state: 'UNAVAILABLE', days: 0, endsAt: null, cardRequired: false };

export const saleStateOf = (plan: DriverPlan): DriverPlanSaleState =>
  plan.saleState ?? (plan.onSale ? 'OPEN' : 'NOT_ON_SALE');

/** The server's moment (UTC, without offset) as a day of here. */
export function dayOf(moment: string | null): string | null {
  if (!moment) return null;
  const at = new Date(/(Z|[+-]\d\d:\d\d)$/.test(moment) ? moment : `${moment}Z`);
  return Number.isNaN(at.getTime()) ? null : todayInBusinessTz(at);
}

const CLOSED: Record<Exclude<DriverPlanSaleState, 'OPEN'>, { bar: string; text: string }> = {
  NOT_ON_SALE: {
    bar: 'Ainda não está à venda',
    text: 'O plano ainda não está à venda. O que é grátis continua funcionando igual.',
  },
  SIGN_UP_CLOSED: {
    bar: 'Ainda não está à venda',
    text: 'O plano ainda não foi aberto para você. O que é grátis continua funcionando igual.',
  },
  CAP_REACHED: {
    bar: 'As vagas acabaram por enquanto',
    text: 'As vagas do plano acabaram por enquanto. O que é grátis continua funcionando igual.',
  },
};

/** What the page says and offers in each state of the plan. */
export function planView(plan: DriverPlan, today: string): PlanView {
  const base: PlanView = { chip: null, text: '', main: null, other: null, bar: '', trial: false };
  const end = dayOf(plan.currentPeriodEnd);
  const subscribe: PlanButton = { act: 'subscribe', label: 'Assinar' };

  if (plan.status === 'ACTIVE') {
    if (plan.cancelAtPeriodEnd) {
      const until = end ? `Vale até ${ddmmyyyy(end)}` : 'Vale até o fim do mês pago';
      return {
        ...base,
        chip: 'Cancelado',
        text: `${until}. Depois você volta para o grátis, e nada é apagado.`,
        main: { act: 'reactivate', label: 'Manter o plano', short: 'Manter' },
        bar: until,
      };
    }
    const next = [
      end ? `Próxima cobrança em ${ddmmyyyy(end)}` : 'Cobrado todo mês no cartão',
      plan.nextChargeCents ? brl(plan.nextChargeCents) : null,
    ];
    return {
      ...base,
      chip: 'Ativo',
      text: `${next.filter(Boolean).join(', ')}.`,
      bar: next[0] ?? '',
    };
  }

  if (plan.status === 'PAYMENT_FAILED') {
    const due = plan.openInvoice ? ` Falta pagar ${brl(plan.openInvoice.amountCents)}.` : '';
    const card: PlanButton = { act: 'card', label: 'Trocar cartão' };
    const payable = httpsLink(plan.openInvoice?.payUrl) !== null;
    return {
      ...base,
      chip: 'Pagamento recusado',
      text: `${plan.failureMessage ?? 'O cartão não passou.'}${due} Até lá, você fica no grátis.`,
      main: payable ? { act: 'pay', label: 'Pagar agora', short: 'Pagar' } : card,
      other: payable ? card : null,
      bar: 'Pagamento recusado',
    };
  }

  const sale = saleStateOf(plan);
  const trial = plan.trial ?? NO_TRIAL;
  if (plan.status === 'TRIAL') {
    const last = dayOf(trial.endsAt);
    const left = last ? Math.max(0, daysBetween(today, last)) : null;
    return {
      ...base,
      chip: 'Teste grátis',
      text:
        (last ? `Seu teste vai até ${ddmmyyyy(last)}. ` : 'Seu teste está valendo. ') +
        'Depois você volta para o grátis, sem cobrança.' +
        (sale === 'OPEN' ? ' Se assinar agora, a cobrança é feita na hora e o teste acaba.' : '') +
        (plan.checkoutPending ? ` ${PENDING}` : ''),
      main: sale !== 'OPEN' ? null : plan.checkoutPending ? GO_ON : subscribe,
      bar:
        left === null
          ? 'Teste grátis'
          : left === 0
            ? 'O teste acaba hoje'
            : `${plural(left, 'dia', 'dias')} de teste`,
      trial: true,
    };
  }

  if (sale !== 'OPEN') return { ...base, ...CLOSED[sale] };

  if (plan.checkoutPending) {
    return {
      ...base,
      text: PENDING,
      main: GO_ON,
      bar: 'Pagamento aberto',
    };
  }

  // There is no trial with a card: the payment page charges at once, so no free days are promised.
  if (trial.state === 'AVAILABLE' && !trial.cardRequired) {
    return {
      ...base,
      text: `${trial.days} dias grátis, sem cartão. Depois você decide se assina.`,
      main: { act: 'trial', label: `Testar ${trial.days} dias grátis`, short: 'Testar' },
      other: { act: 'subscribe', label: 'Assinar agora' },
      bar: `Depois de ${trial.days} dias grátis`,
      trial: true,
    };
  }

  const again =
    plan.status === 'ENDED'
      ? 'Seu plano terminou. '
      : trial.state === 'USED'
        ? 'Seu teste grátis terminou. '
        : '';
  return {
    ...base,
    text: `${again}Cobrado todo mês no cartão. Cancele quando quiser.`,
    main: subscribe,
    bar: 'Cancele quando quiser',
  };
}

const BRANDS: Readonly<Record<string, string>> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  elo: 'Elo',
  amex: 'American Express',
  hipercard: 'Hipercard',
};

/** "Visa final 4242, vence 08/29". */
export function cardText(plan: DriverPlan): string | null {
  const card = plan.paymentMethod;
  if (!card?.last4) return null;
  const brand = card.brand ? (BRANDS[card.brand.toLowerCase()] ?? 'Cartão') : 'Cartão';
  const until =
    card.expMonth && card.expYear
      ? `, vence ${String(card.expMonth).padStart(2, '0')}/${String(card.expYear).slice(-2)}`
      : '';
  return `${brand} final ${card.last4}${until}`;
}
