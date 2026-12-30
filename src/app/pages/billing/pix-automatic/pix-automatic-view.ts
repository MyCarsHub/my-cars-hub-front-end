import { HttpErrorResponse } from '@angular/common/http';

import { parseApiError } from '../../../services/api-error';
import type { BillingSummary, PixAutomatic } from '../../../types/billing.types';
import { formatDayMonth, parseServerTime } from '../../../utils/server-time';
import { formatCents } from '../billing-format';
import { type PixHold, pixHold } from './pix-confirmation';

/**
 * O Pix Automático na Assinatura, em palavras. Funções puras: o resumo entra, o texto sai. Nenhum
 * valor é calculado aqui, e sem o campo `pixAutomatic` tudo devolve vazio: a página fica como era.
 */

/** A última fatura está paga e há uma mais antiga em aberto, que o app não cobra. */
const OLDER_INVOICE = 'OLDER_INVOICE_OPEN';

/** Cobrança que o Pix Automático não vai conseguir fazer. */
type Broken = 'REVOKED' | 'REAUTHORIZE' | 'SCHEDULED_PLAN' | 'ABOVE_LIMIT';

export interface PixNotice {
  readonly tone: 'info' | 'warning';
  readonly text: string;
  /** Não deu para ler: a mensagem traz o "Tentar de novo". */
  readonly reread?: boolean;
}

export interface PixMethodView {
  /** O bloco branco: "Pix Automático", a situação numa palavra e a linha de baixo. */
  readonly value: string;
  readonly line: string;
}

export interface PixOffer {
  /** "Autorizar de novo" quando já houve uma autorização. */
  readonly again: boolean;
  /** "R$ 450,00"; nulo quando o servidor não disse. */
  readonly max: string | null;
  readonly yearly: boolean;
}

export function pixIsCurrent(sum: BillingSummary | null): boolean {
  return sum?.pixAutomatic?.current === true;
}

/** Autorizado, cobrindo a próxima cobrança e lido agora: ela sai mesmo por aqui. */
export function pixIsWorking(sum: BillingSummary | null): boolean {
  const pix = sum?.pixAutomatic;
  return !!pix && pix.current && pix.state === 'ACTIVE' && brokenOf(pix) === null;
}

function brokenOf(pix: PixAutomatic): Broken | null {
  if (!pix.current) return null;
  if (pix.state === 'REVOKED' || pix.state === 'REAUTHORIZE') return pix.state;
  if (pix.state !== 'ACTIVE') return null;
  if (pix.scheduledPlanNotCovered) return 'SCHEDULED_PLAN';
  return pix.nextChargeAboveLimit ? 'ABOVE_LIMIT' : null;
}

function isOwing(sum: BillingSummary): boolean {
  return sum.state === 'PAST_DUE' || sum.state === 'BLOCKED';
}

/** O bloco da forma de pagamento; nulo quando quem paga é o cartão. */
export function pixMethod(sum: BillingSummary | null): PixMethodView | null {
  const pix = sum?.pixAutomatic;
  if (!pix?.current) return null;
  const upTo =
    pix.maxAmountCents == null
      ? 'Autorizado no seu banco.'
      : `Até ${unbroken(formatCents(pix.maxAmountCents))} por cobrança.`;
  switch (pix.state) {
    case 'ACTIVE':
      return { value: 'Ativo', line: upTo };
    case 'REVOKED':
      return { value: 'Cancelado', line: 'No app do seu banco.' };
    case 'REAUTHORIZE':
      return { value: 'Parado', line: 'Falta autorizar de novo.' };
    default:
      return { value: '', line: 'Não conseguimos ler a autorização agora.' };
  }
}

/** Uma mensagem por vez, a que mais importa agora. O que está em confirmação vence: ninguém paga duas vezes. */
export function pixNotice(
  sum: BillingSummary | null,
  canUpdateCard: boolean,
  failure: string | null = null,
): PixNotice | null {
  const pix = sum?.pixAutomatic;
  if (!sum || !pix) return null;
  const owing = isOwing(sum);
  const hold = pixHold(sum);
  if (hold === 'IN_PROGRESS') return { tone: 'info', text: progressText(owing, pix.current) };
  if (hold === 'UNKNOWN') return { tone: 'info', text: unreadText(owing), reread: true };
  if (!pix.current) return waitingInvoice(sum, pix);
  // Terminando, não há próxima cobrança que falhe.
  const broken = sum.cancelAtPeriodEnd && !owing ? null : brokenOf(pix);
  if (broken) return { tone: 'warning', text: brokenText(broken, sum, pix, canUpdateCard) };
  if (owing) {
    return {
      tone: 'info',
      text: [
        failure,
        'A fatura em aberto não sai pelo Pix Automático.',
        canPay(sum) ? 'Pague essa fatura aqui na página.' : null,
      ]
        .filter(Boolean)
        .join(' '),
    };
  }
  return pix.state === 'UNKNOWN'
    ? { tone: 'info', text: 'Não conseguimos ler seu Pix Automático agora.', reread: true }
    : null;
}

function unreadText(owing: boolean): string {
  return owing
    ? 'Não conseguimos ler se há um pagamento em confirmação no seu banco. Espere antes de pagar, para não pagar duas vezes.'
    : 'Não conseguimos ler seu Pix Automático agora.';
}

function progressText(owing: boolean, current: boolean): string {
  if (owing) {
    return 'Há um pagamento em confirmação no seu banco. Espere o resultado antes de pagar de novo.';
  }
  return current
    ? 'Seu banco está confirmando a renovação. Leva de 3 a 7 dias e não é atraso. Você não precisa fazer nada.'
    : 'Seu banco ainda está confirmando esta renovação pelo Pix. Leva de 3 a 7 dias e não é atraso. As próximas cobranças usam o cartão.';
}

/** Há fatura aberta, mas a página não tem como recebê-la agora: diz por que o Pix não aparece. */
function waitingInvoice(sum: BillingSummary, pix: PixAutomatic): PixNotice | null {
  if (!sum.canManage || pix.unavailableReason !== 'OPEN_INVOICE' || canPay(sum)) return null;
  return {
    tone: 'info',
    text: 'Há uma fatura em aberto. Depois que ela for paga, você pode autorizar o Pix Automático.',
  };
}

function brokenText(
  broken: Broken,
  sum: BillingSummary,
  pix: PixAutomatic,
  canUpdateCard: boolean,
): string {
  const wayOut = brokenWayOut(broken, sum, pix, canUpdateCard);
  switch (broken) {
    case 'REVOKED':
      return `O Pix Automático foi cancelado no seu banco, e a próxima cobrança não vai passar. ${wayOut}`.trim();
    case 'REAUTHORIZE':
      return `${periodChanged(sum, pix)} ${wayOut}`.trim();
    case 'SCHEDULED_PLAN':
      return `${scheduledNotCovered(sum)} ${wayOut}`.trim();
    default:
      return `${aboveLimit(sum, pix)} ${wayOut}`.trim();
  }
}

/**
 * Dá para autorizar, e a autorização nova pagaria a próxima cobrança. Com o máximo do plano abaixo dela
 * (extras do mês), outra autorização falharia igual.
 */
function offers(sum: BillingSummary, pix: PixAutomatic): boolean {
  const next = sum.nextChargeAmountCents ?? 0;
  return pix.available && (pix.offerMaxAmountCents == null || pix.offerMaxAmountCents >= next);
}

function brokenWayOut(
  broken: Broken,
  sum: BillingSummary,
  pix: PixAutomatic,
  canUpdateCard: boolean,
): string {
  if (broken === 'SCHEDULED_PLAN') {
    return canUpdateCard ? 'Troque para cartão antes disso ou desfaça a mudança em Conta.' : '';
  }
  if (pix.unavailableReason === 'OPEN_INVOICE') {
    const then = canUpdateCard ? 'autorize de novo ou troque para cartão' : 'autorize de novo';
    return `Pague primeiro a fatura em aberto. Depois, ${then}.`;
  }
  if (!offers(sum, pix)) return canUpdateCard ? 'Troque para cartão.' : '';
  return canUpdateCard ? 'Autorize de novo ou troque para cartão.' : 'Autorize de novo.';
}

/** Os dois períodos só saem quando os dois são conhecidos e diferentes. */
function periodChanged(sum: BillingSummary, pix: PixAutomatic): string {
  const yearlyPlan = sum.plan?.period === 'YEARLY';
  const known = !!sum.plan && !!pix.authorizedSchedule;
  if (known && (pix.authorizedSchedule === 'yearly') !== yearlyPlan) {
    return yearlyPlan
      ? 'Você autorizou uma cobrança mensal, e seu plano agora é anual. A autorização antiga não vale mais.'
      : 'Você autorizou uma cobrança anual, e seu plano agora é mensal. A autorização antiga não vale mais.';
  }
  return 'Seu plano mudou entre mensal e anual, e a autorização antiga não vale mais.';
}

function scheduledNotCovered(sum: BillingSummary): string {
  const at = parseServerTime(sum.scheduledChangeAt ?? null);
  const when = at ? ` de ${formatDayMonth(at)}` : '';
  return `Sua autorização do Pix Automático não cobre a mudança de plano${when}, e essa cobrança não vai passar.`;
}

function aboveLimit(sum: BillingSummary, pix: PixAutomatic): string {
  const next = sum.nextChargeAmountCents;
  return next != null && pix.maxAmountCents != null
    ? `A próxima cobrança, de ${formatCents(next)}, passa do máximo que você autorizou, de ${formatCents(pix.maxAmountCents)}.`
    : 'A próxima cobrança passa do máximo que você autorizou.';
}

/**
 * O que oferecer: a primeira autorização, ou outra quando a atual não serve. Autorizado e em ordem,
 * nada: um segundo pedido ao banco só confundiria.
 */
export function pixOffer(sum: BillingSummary | null): PixOffer | null {
  const pix = sum?.pixAutomatic;
  if (!sum?.canManage || !pix || !offers(sum, pix) || pixHold(sum)) return null;
  const again = brokenOf(pix) !== null;
  if (pix.current && !again) return null;
  return {
    again,
    max: pix.offerMaxAmountCents == null ? null : formatCents(pix.offerMaxAmountCents),
    yearly: pix.schedule === 'yearly',
  };
}

export interface PixFirst {
  readonly kind: 'pay' | 'help';
  /** "Pagar R$ 149,90" ou "Falar com o suporte". */
  readonly label: string;
  readonly detail: string;
}

/**
 * Com fatura em aberto não dá para autorizar: a linha da oferta vira o passo que vem antes. A última
 * fatura se paga na página; uma mais antiga a página não cobra, e quem acerta é o suporte.
 */
export function pixFirst(sum: BillingSummary | null): PixFirst | null {
  const pix = sum?.pixAutomatic;
  if (!sum?.canManage || !pix || pixHold(sum)) return null;
  const again = brokenOf(pix) !== null;
  const settled = pix.current && !again;
  const then = `você autoriza o Pix Automático${again ? ' de novo' : ''}.`;
  if (pix.unavailableReason === OLDER_INVOICE) {
    return {
      kind: 'help',
      label: 'Falar com o suporte',
      detail: settled
        ? 'Há uma fatura antiga em aberto. A gente acerta essa fatura com você.'
        : `Há uma fatura antiga em aberto. Depois de acertar essa fatura, ${then}`,
    };
  }
  if (pix.unavailableReason !== 'OPEN_INVOICE' || settled) return null;
  if (!sum.openInvoice || !canPay(sum)) return null;
  return {
    kind: 'pay',
    label: `Pagar ${unbroken(formatCents(sum.openInvoice.amountCents))}`,
    detail: `Primeiro a fatura em aberto. Depois ${then}`,
  };
}

function canPay(sum: BillingSummary): boolean {
  const ways = sum.actions.includes('PAY_NOW') || sum.payWith.includes('PIX');
  return sum.canManage && isOwing(sum) && sum.openInvoice !== null && ways;
}

/**
 * O checkout do plano aceita Pix? Quem está em teste não tem o que autorizar (`available` é falso),
 * mas o campo só vem com a opção ligada. Com ela desligada ele ainda vem para quem já autorizou:
 * `OFF` descarta quem paga com Pix, e a confirmação em curso, quem acabou de voltar ao cartão.
 */
export function checkoutTakesPix(sum: BillingSummary | null): boolean {
  const pix = sum?.pixAutomatic;
  return !!pix && (pix.available || (pix.state === 'OFF' && !pixHold(sum)));
}

export interface PixFailure {
  readonly text: string;
  /** Repetir pode resolver. Nas recusas, o caminho é outro e o botão some. */
  readonly retry: boolean;
  /** Quem resolve é o suporte. */
  readonly help?: boolean;
}

/** Os códigos de recusa, iguais no 409 da autorização e no `unavailableReason` do resumo. */
const REFUSED: Record<string, string> = {
  CANCELLATION_SCHEDULED:
    'Sua assinatura está com o cancelamento marcado. Reative a assinatura e depois autorize o Pix Automático.',
  PLAN_CHANGE_SCHEDULED:
    'Há uma mudança de plano marcada. Autorize depois que ela acontecer, ou desfaça a mudança em Conta.',
  OPEN_INVOICE:
    'Há uma fatura em aberto. Pague essa fatura primeiro e depois autorize o Pix Automático.',
  [OLDER_INVOICE]:
    'Há uma fatura antiga em aberto. Fale com o suporte para acertar essa fatura e depois autorize o Pix Automático.',
  PAYMENT_IN_PROGRESS:
    'Seu banco está confirmando um pagamento desta assinatura. Autorize o Pix Automático depois que ele terminar.',
  PIX_AUTOMATIC_NOT_AVAILABLE:
    'O Pix Automático não está disponível agora para esta assinatura. Tente mais tarde ou use o cartão.',
};

/** Por que a autorização feita no banco não vai valer; nulo enquanto ela ainda pode chegar. */
export function pixDiscarded(sum: BillingSummary | null): string | null {
  const reason = sum?.pixAutomatic?.unavailableReason;
  return reason ? (REFUSED[reason] ?? REFUSED['PIX_AUTOMATIC_NOT_AVAILABLE']) : null;
}

/**
 * O banco confirmou, mas o máximo ficou abaixo da próxima cobrança. Só com o máximo já no que o
 * servidor pediria hoje: menor que isso, pode ser ainda a autorização antiga.
 */
export function pixFallsShort(sum: BillingSummary | null): boolean {
  const pix = sum?.pixAutomatic;
  return (
    !!pix &&
    brokenOf(pix) === 'ABOVE_LIMIT' &&
    pix.maxAmountCents != null &&
    pix.offerMaxAmountCents != null &&
    pix.maxAmountCents >= pix.offerMaxAmountCents
  );
}

const NOT_COVERED = 'PIX_AUTOMATIC_DOES_NOT_COVER_PLAN';

/** A troca de plano que a autorização não paga; nulo em qualquer outra recusa. */
export function planNotCovered(code: string | null, message: string | null): string | null {
  if (code !== NOT_COVERED) return null;
  return (
    message ??
    'Sua autorização do Pix Automático não cobre este plano. Troque para cartão, mude de plano e, depois que a mudança acontecer, autorize o Pix Automático de novo.'
  );
}

const refusal = (text: string): PixFailure => ({ text, retry: false });
const again = (text: string): PixFailure => ({ text, retry: true });

/** Cada erro da abertura da autorização, com o que fazer. Neste passo nada é cobrado, nem sem resposta. */
export function pixFailure(err: unknown): PixFailure {
  const { status, code } = parseApiError(err);
  if (!(err instanceof HttpErrorResponse)) return again(NO_ANSWER);
  switch (status) {
    case 400:
      return refusal(
        'Não encontramos a assinatura desta empresa. Atualize a página. Se você ainda não assina, escolha um plano.',
      );
    case 403:
      return refusal('Só o dono da empresa pode autorizar o Pix Automático, na conta dele.');
    case 404:
      return refusal(
        'O Pix Automático não está disponível agora. Sua forma de pagamento continua a mesma.',
      );
    case 409:
      return {
        ...refusal(REFUSED[code ?? ''] ?? REFUSED['PIX_AUTOMATIC_NOT_AVAILABLE']),
        help: code === OLDER_INVOICE,
      };
    case 429:
      return again('Foram muitas tentativas seguidas. Espere alguns minutos e tente de novo.');
    case 503:
      return again(
        'A Stripe não abriu a autorização agora. Nada foi cobrado. Tente de novo em instantes.',
      );
    default:
      return again(NO_ANSWER);
  }
}

const NO_ANSWER = 'Não conseguimos abrir a autorização. Nada foi cobrado. Tente de novo.';

/** A volta de "Trocar cartão". Com o Pix em uso (ou já cancelado no banco), sair sem salvar não muda nada. */
export function cardReturnMessage(
  outcome: string | null | undefined,
  usedPix: boolean,
  owing: boolean,
  hold: PixHold | null = null,
): { readonly saved: boolean; readonly text: string } {
  if (usedPix && outcome !== 'UPDATED') {
    return {
      saved: false,
      text: 'Nenhum cartão novo foi salvo. Sua forma de pagamento não mudou.',
    };
  }
  if (owing && hold) {
    const wait =
      hold === 'IN_PROGRESS'
        ? 'Seu banco ainda está confirmando o pagamento desta fatura. Espere o resultado antes de pagar.'
        : 'Não conseguimos ler se há um pagamento em confirmação no seu banco. Espere antes de pagar a fatura.';
    return { saved: true, text: `Cartão atualizado. ${wait}` };
  }
  const next = owing
    ? 'Pague a fatura em aberto para liberar o acesso na hora.'
    : 'As próximas cobranças usam o cartão novo.';
  return {
    saved: true,
    text: `Cartão atualizado. ${next}${usedPix ? ' O Pix Automático foi encerrado.' : ''}`,
  };
}

/** "R$" não fica sozinho no fim da linha. */
function unbroken(text: string): string {
  return text.replace('R$ ', 'R$\u00A0');
}
