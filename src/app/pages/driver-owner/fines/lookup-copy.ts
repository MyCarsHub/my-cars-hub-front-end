import type { DriverLookup, DriverLookupStatus } from '../../../types/driver-fine.types';
import { brl, ddmm, ddmmyyyy, plural } from '../../driver-finance/driver-finance.calc';

/** Why he cannot look up now, and the one thing that solves it (`null` = only waiting). */
export interface LookupBlock {
  readonly title: string;
  readonly text: string;
  readonly link: { readonly route: string; readonly label: string } | null;
  /** One is running: reading again is what helps. */
  readonly again?: boolean;
}

const LATER: LookupBlock = {
  title: 'A busca está fora do ar',
  text: 'Tente de novo mais tarde. As multas que você já tem continuam aqui.',
  link: null,
  again: true,
};
const RUNNING: LookupBlock = {
  title: 'Uma busca está em andamento',
  text: 'Ela pode levar alguns minutos. As multas novas aparecem na lista.',
  link: null,
  again: true,
};

/** The reasons that say that one is still waiting for its answer. */
export const LOOKUP_BUSY: ReadonlySet<string> = new Set([
  'FINES_LOOKUP_PENDING',
  'FINES_LOOKUP_IN_PROGRESS',
]);

/** It has no end yet: what it brought and what it cost are not known. */
export const isLookupOpen = (lookup: DriverLookup): boolean =>
  lookup.result === 'RUNNING' || lookup.result === 'WAITING';

/** Only the server's word counts: a row left without an end is not one running. */
export const isLookupRunning = (status: DriverLookupStatus): boolean =>
  LOOKUP_BUSY.has(status.blockedReason ?? '');

/**
 * The last one has no end, and the server gives a reason that comes before "one is running" (no plan,
 * provider down): it may be running still. By a limit, or if it would take another, it is over.
 */
export function mayStillRun(status: DriverLookupStatus): boolean {
  if (!status.last || !isLookupOpen(status.last) || status.canLookupNow) return false;
  return !status.blockedReason?.startsWith('FINES_MANUAL_');
}

/**
 * "Última busca em 21/12: 2 multas encontradas. Custou R$ 5,36." Never on which invoice: the plan
 * closes one each month, and this may be of a closed one.
 */
export function lastLookupLine(status: DriverLookupStatus): string | null {
  const { last } = status;
  if (!last) return null;
  const when = `Última busca em ${ddmm(last.date)}`;
  if (isLookupOpen(last)) return `${when}: não terminou.`;
  const { title, price } = lookupResult(last);
  const cost = last.priceCents > 0 ? `Custou ${brl(last.priceCents)}.` : (price ?? '');
  return `${when}: ${title.charAt(0).toLowerCase()}${title.slice(1)}. ${cost}`.trim();
}

export function lookupBlock(reason: string, status: DriverLookupStatus | null): LookupBlock {
  switch (reason) {
    case 'OWN_CAR_REQUIRED':
      return {
        title: 'Cadastre o seu carro',
        text: 'A busca usa a placa e o RENAVAM dele.',
        link: { route: '/meu-carro/novo', label: 'Cadastrar carro' },
      };
    case 'DRIVER_PLAN_REQUIRED':
      return {
        title: 'A busca vem com o plano',
        text: `${status ? `Com ele, ${plural(status.freePerMonth, 'busca grátis', 'buscas grátis')} por mês. ` : ''}Lançar multas à mão continua grátis.`,
        link: { route: '/meu-plano', label: 'Ver o plano' },
      };
    case 'FINES_VEHICLE_NOT_QUERYABLE':
      return {
        title: 'Falta completar o carro',
        text: 'Informe o RENAVAM e o estado da placa para buscar as multas.',
        link: { route: '/meu-carro/editar', label: 'Completar o carro' },
      };
    case 'FINES_LOOKUP_PENDING':
    case 'FINES_LOOKUP_IN_PROGRESS':
      return RUNNING;
    case 'FINES_MANUAL_VEHICLE_LIMIT':
      return {
        title: 'Limite do mês atingido',
        text: `${status ? `Você já fez ${status.lookupsThisMonth} buscas este mês. ` : ''}Dia 1º libera de novo.`,
        link: null,
      };
    case 'FINES_MANUAL_CAP_REACHED':
      return {
        title: 'Limite de gasto do mês atingido',
        text: 'Dia 1º libera de novo.',
        link: null,
      };
    case 'FINES_MANUAL_UNAVAILABLE':
      return {
        title: 'A grátis deste mês já foi usada',
        text: `${status?.freeAgainOn ? `A próxima grátis é em ${ddmm(status.freeAgainOn)}. ` : ''}Seu plano está para acabar, então não dá para comprar outra.`,
        link: { route: '/meu-plano', label: 'Ver o plano' },
      };
    default:
      return LATER;
  }
}

/** The small line of the row "Buscar multas do carro". */
export function lookupLine(status: DriverLookupStatus | null): string {
  if (!status) return 'No país, no estado e nos radares';
  if (status.blockedReason === 'DRIVER_PLAN_REQUIRED') {
    return `Com o plano, ${status.freePerMonth} grátis por mês`;
  }
  if (status.nextIsFree) {
    return `${status.freePerMonth} busca grátis por mês. Depois, ${brl(status.paidPriceCents)}`;
  }
  const again = status.freeAgainOn ? `. Grátis de novo em ${ddmm(status.freeAgainOn)}` : '';
  return `${brl(status.nextPriceCents)} cada${again}`;
}

export interface LookupResultText {
  readonly title: string;
  readonly text: string;
  /** What it cost, only from the server's answer. `null` = not settled yet. */
  readonly price: string | null;
  readonly warning: string | null;
}

/** What this lookup cost. Asked again in a short time (`replayed`), the server gives the same one back. */
function priceText(lookup: DriverLookup, replayed: boolean): string | null {
  if (isLookupOpen(lookup)) return null;
  if (replayed) return 'Nada novo foi cobrado.';
  if (lookup.priceCents > 0) return `${brl(lookup.priceCents)}, na próxima fatura do plano.`;
  return lookup.free && lookup.result !== 'FAILED'
    ? 'Foi a grátis do mês.'
    : 'Esta busca não foi cobrada.';
}

export function lookupResult(lookup: DriverLookup, replayed = false): LookupResultText {
  const price = priceText(lookup, replayed);
  const unlisted = lookup.unlistedFines.length;
  const warning =
    [
      lookup.partial ? 'Uma das bases públicas não respondeu, então pode faltar alguma multa.' : '',
      unlisted
        ? `${plural(unlisted, 'multa veio', 'multas vieram')} sem os dados completos e não ${unlisted === 1 ? 'entrou' : 'entraram'} na lista.`
        : '',
    ]
      .filter(Boolean)
      .join(' ') || null;
  const base = { price, warning };
  switch (lookup.result) {
    case 'DONE':
      return lookup.finesFound === 0
        ? { ...base, title: 'Nenhuma multa encontrada', text: `Busca de ${ddmmyyyy(lookup.date)}.` }
        : {
            ...base,
            title: plural(lookup.finesFound, 'multa encontrada', 'multas encontradas'),
            text: lookup.finesCreated
              ? `${plural(lookup.finesCreated, 'nova entrou', 'novas entraram')} na sua lista.`
              : 'Todas já estavam na sua lista.',
          };
    case 'CAR_NOT_FOUND':
      return {
        ...base,
        title: 'O carro não foi encontrado',
        text: 'Confira a placa e o RENAVAM em Meu carro.',
      };
    case 'FAILED':
      return { ...base, title: 'A busca não terminou', text: 'Tente de novo mais tarde.' };
    default:
      return { ...base, title: RUNNING.title, text: RUNNING.text };
  }
}
