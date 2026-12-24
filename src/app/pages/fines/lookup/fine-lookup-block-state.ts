import type { DataListNote } from '../../../components/lists/data-list/data-list-state';
import type {
  FineLookupFrequency,
  FineLookupSettings,
  FineLookupUnavailableReason,
} from '../../../types/fine-lookup-settings.types';
import type { FineLookupUsage } from '../../../types/fine-lookup.types';
import { unitPrice } from './fine-lookup-pricing-copy';
import { dayMonth } from './fine-lookup-usage-copy';

/** Para onde vai quem ainda não pode ligar a busca. */
export interface LookupExit {
  readonly label: string;
  readonly link: '/billing' | '/suporte';
}

/**
 * O que a página Multas mostra da busca automática. `hidden`: desligada na plataforma. `offer`: o
 * bloco grande, só para quem pode ligar agora. `stopped`: ligada e gravada, mas a cobrança a parou.
 */
export type LookupBlock =
  | { readonly kind: 'loading' | 'failed' | 'hidden' | 'manager' }
  | { readonly kind: 'on' | 'offer'; readonly settings: FineLookupSettings }
  | {
      readonly kind: 'stopped' | 'unavailable';
      readonly settings: FineLookupSettings;
      readonly sentence: string;
      readonly exit: LookupExit;
    };

interface Reason {
  /** Nunca ligada: a frase inteira. */
  readonly never: string;
  /** Ligada e parada: o que completa "A busca semanal parou porque". */
  readonly because: string;
  readonly back?: string;
  readonly exit: LookupExit;
}

const PLANS: LookupExit = { label: 'Ver planos', link: '/billing' };
const SUBSCRIPTION: LookupExit = { label: 'Ver assinatura', link: '/billing' };
const TALK: LookupExit = { label: 'Falar com a gente', link: '/suporte' };

const REASON: Record<FineLookupUnavailableReason, Reason> = {
  NO_SUBSCRIPTION: {
    never: 'A busca é cobrada na assinatura mensal, e você ainda não tem uma.',
    because: 'você não tem uma assinatura mensal',
    exit: PLANS,
  },
  TRIAL: {
    never: 'No teste grátis ela ainda não fica disponível. Com a assinatura mensal no cartão, você liga aqui.',
    because: 'no teste grátis ela não fica disponível',
    back: 'Ela volta com a assinatura mensal no cartão.',
    exit: SUBSCRIPTION,
  },
  PARTNER: {
    never: 'Sua conta é parceira e não tem assinatura mensal no cartão, que é onde a busca é cobrada.',
    because: 'sua conta é parceira e não tem assinatura mensal no cartão',
    exit: TALK,
  },
  NOT_STRIPE: {
    never: 'A busca é cobrada no cartão, e sua assinatura usa outra forma de pagamento.',
    because: 'é cobrada no cartão, e sua assinatura usa outra forma de pagamento',
    exit: SUBSCRIPTION,
  },
  NOT_MONTHLY: {
    never: 'A busca só funciona com a assinatura mensal, e a sua usa outro período.',
    because: 'só funciona com a assinatura mensal, e a sua usa outro período',
    exit: SUBSCRIPTION,
  },
  PAST_DUE: {
    never: 'Há um pagamento da assinatura em atraso. Depois dele, você liga aqui.',
    because: 'há um pagamento da assinatura em atraso',
    back: 'Ela volta sozinha depois do pagamento.',
    exit: { label: 'Ver pagamento', link: '/billing' },
  },
  CANCELED: {
    never: 'A busca é cobrada na assinatura mensal, e a sua foi cancelada.',
    because: 'sua assinatura foi cancelada',
    exit: PLANS,
  },
  CANCELING: {
    never: 'Sua assinatura está marcada para terminar. Se você continuar com ela, pode ligar a busca.',
    because: 'sua assinatura está marcada para terminar',
    back: 'Ela volta se você continuar com a assinatura.',
    exit: SUBSCRIPTION,
  },
  NOT_LINKED: {
    never: 'Sua assinatura ainda não está pronta para cobrar a busca. A gente resolve com você.',
    because: 'sua assinatura ainda não está pronta para cobrar a busca',
    back: 'A gente resolve com você.',
    exit: TALK,
  },
};

const NAME: Record<FineLookupFrequency, string> = {
  MONTHLY: 'mensal',
  BIWEEKLY: 'quinzenal',
  WEEKLY: 'semanal',
};

/** A primeira linha que servir ganha. `undefined` = lendo; `null` = a leitura falhou. */
export function lookupBlock(
  settings: FineLookupSettings | null | undefined,
  owner: boolean,
): LookupBlock {
  if (settings === undefined) return { kind: 'loading' };
  if (settings === null) return { kind: 'failed' };
  if (!settings.lookupEnabled) return { kind: 'hidden' };
  if (settings.effectiveFrequency !== 'NONE') return { kind: 'on', settings };
  if (!owner) return { kind: 'manager' };
  if (!settings.paidFrequenciesAvailable) return blocked(settings);
  // Sem o preço não há o que confirmar, e nada pago é ligado sem o preço na tela.
  return unitPrice(settings, 'MONTHLY') === null ? { kind: 'failed' } : { kind: 'offer', settings };
}

function blocked(settings: FineLookupSettings): LookupBlock {
  const reason = settings.unavailableReason ? REASON[settings.unavailableReason] : undefined;
  const exit = reason?.exit ?? SUBSCRIPTION;
  if (settings.frequency === 'NONE') {
    const sentence = reason?.never ?? 'A busca automática não está disponível para a sua assinatura agora.';
    return { kind: 'unavailable', settings, sentence, exit };
  }
  const stopped = `A busca ${NAME[settings.frequency]} parou`;
  const sentence = reason
    ? [`${stopped} porque ${reason.because}.`, reason.back].filter(Boolean).join(' ')
    : `${stopped}.`;
  return { kind: 'stopped', settings, sentence, exit };
}

/** O bloco leva a única ação laranja da página: "Nova multa" fica neutro ao lado dele. */
export function leadsThePage(block: LookupBlock): boolean {
  return block.kind === 'offer' || block.kind === 'loading';
}

/** Quem pode ligar agora: o convite das outras telas e o `?buscar=ligar`. */
export function canTurnOn(settings: FineLookupSettings | null | undefined, owner: boolean): boolean {
  return lookupBlock(settings, owner).kind === 'offer';
}

const MAY_MISS = 'Multa em prazo de defesa e algumas de prefeitura podem não aparecer.';
const MAY_EXIST = 'Pode existir multa que ainda não aparece aqui.';

/**
 * A lista sem nenhuma multa e sem filtro. Só afirma da busca o que foi lido. `null`: o Buscador está
 * desligado na plataforma, e a lista fica com a frase e o botão de sempre.
 */
export function lookupEmpty(
  block: LookupBlock,
  usage: FineLookupUsage | null,
): Required<DataListNote> | null {
  if (block.kind === 'hidden') return null;
  if (block.kind === 'on') return { icon: 'alert', title: 'Nenhuma multa encontrada', text: searchedText(block.settings, usage) };
  const known = block.kind !== 'loading' && block.kind !== 'failed';
  return {
    icon: 'alert',
    title: 'Nenhuma multa cadastrada',
    text: known ? `Nenhuma busca automática está ligada. ${MAY_EXIST}` : MAY_EXIST,
  };
}

function searchedText(settings: FineLookupSettings, usage: FineLookupUsage | null): string {
  const next = settings.nextRunDate ? dayMonth(settings.nextRunDate) : null;
  if (usage && !usage.lastRun) return next ? `A primeira busca é em ${next}.` : MAY_MISS;
  const last = usage?.lastRun ? `Última busca em ${dayMonth(usage.lastRun.date)}` : null;
  if (!last && !next) return MAY_MISS;
  const when = last && next ? `${last}, próxima em ${next}.` : last ? `${last}.` : `Próxima busca em ${next}.`;
  return `${when} ${MAY_MISS}`;
}
