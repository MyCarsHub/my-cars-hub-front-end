import { HttpErrorResponse } from '@angular/common/http';

import { parseApiError } from '../../../services/api-error';
import type { BillingSummary, PixAutomatic } from '../../../types/billing.types';
import { formatCents } from '../billing-format';

/**
 * O Pix Automático na Assinatura, em palavras. Funções puras: o resumo entra, o texto sai. Nenhum
 * valor é calculado aqui, e sem o campo `pixAutomatic` tudo devolve vazio: a página fica como era.
 */

/** Cobrança que o Pix Automático não vai conseguir fazer: precisa de uma autorização nova. */
type Broken = 'REVOKED' | 'REAUTHORIZE' | 'ABOVE_LIMIT';

export interface PixNotice {
  readonly tone: 'info' | 'warning';
  readonly text: string;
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

/** A renovação espera o banco: o período seguinte ainda não tem data nem valor a afirmar. */
export function pixInProgress(sum: BillingSummary | null): boolean {
  return pixIsCurrent(sum) && sum?.pixAutomatic?.paymentInProgress === true;
}

/** Autorizado, dentro do limite e lido agora: a próxima cobrança sai mesmo por aqui. */
export function pixIsWorking(sum: BillingSummary | null): boolean {
  const pix = sum?.pixAutomatic;
  return !!pix && pix.current && pix.state === 'ACTIVE' && !pix.nextChargeAboveLimit;
}

function brokenOf(pix: PixAutomatic): Broken | null {
  if (!pix.current) return null;
  if (pix.state === 'REVOKED' || pix.state === 'REAUTHORIZE') return pix.state;
  return pix.state === 'ACTIVE' && pix.nextChargeAboveLimit ? 'ABOVE_LIMIT' : null;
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
  if (!sum || !pix?.current) return null;
  const owing = sum.state === 'PAST_DUE' || sum.state === 'BLOCKED';
  if (pix.paymentInProgress) {
    return {
      tone: 'info',
      text: owing
        ? 'Há um pagamento em confirmação no seu banco. Espere o resultado antes de pagar de novo.'
        : 'Seu banco está confirmando a renovação. Leva de 3 a 7 dias e não é atraso. Você não precisa fazer nada.',
    };
  }
  // Terminando, não há próxima cobrança que falhe.
  const broken = sum.cancelAtPeriodEnd && !owing ? null : brokenOf(pix);
  if (broken) return { tone: 'warning', text: brokenText(broken, sum, pix, canUpdateCard) };
  if (owing) {
    return {
      tone: 'info',
      text: `${failure ?? ''} A fatura em aberto não sai pelo Pix Automático. Pague em “Pagar agora”.`.trim(),
    };
  }
  return null;
}

function brokenText(
  broken: Broken,
  sum: BillingSummary,
  pix: PixAutomatic,
  canUpdateCard: boolean,
): string {
  const wayOut = pix.available
    ? canUpdateCard
      ? 'Autorize de novo ou troque para cartão.'
      : 'Autorize de novo.'
    : canUpdateCard
      ? 'Troque para cartão.'
      : '';
  switch (broken) {
    case 'REVOKED':
      return `O Pix Automático foi cancelado no seu banco, e a próxima cobrança não vai passar. ${wayOut}`.trim();
    case 'REAUTHORIZE':
      return `Seu plano mudou entre mensal e anual, e a autorização antiga não vale mais. ${wayOut}`.trim();
    default:
      return `${aboveLimit(sum, pix)} ${wayOut}`.trim();
  }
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
  if (!sum?.canManage || !pix?.available) return null;
  const again = brokenOf(pix) !== null;
  if (pix.current && (!again || pix.paymentInProgress)) return null;
  return {
    again,
    max: pix.offerMaxAmountCents == null ? null : formatCents(pix.offerMaxAmountCents),
    yearly: pix.schedule === 'yearly',
  };
}

/** A fatura vencida que a autorização NÃO paga. */
export function openInvoiceNote(sum: BillingSummary | null): string | null {
  if (sum?.state !== 'PAST_DUE' && sum?.state !== 'BLOCKED') return null;
  const cents = sum.openInvoice?.amountCents ?? sum.amountDueCents;
  const which =
    cents == null ? 'A fatura em aberto' : `A fatura em aberto, de ${formatCents(cents)},`;
  return `${which} não é paga por esta autorização. Ela continua em “Pagar agora”.`;
}

/**
 * O checkout do plano aceita Pix? Quem está em teste não tem o que autorizar (`available` é falso),
 * mas o campo só vem com a opção ligada; `OFF` descarta o de quem já autorizou, que vem mesmo com ela
 * desligada.
 */
export function checkoutTakesPix(sum: BillingSummary | null): boolean {
  const pix = sum?.pixAutomatic;
  return !!pix && (pix.available || pix.state === 'OFF');
}

export interface PixFailure {
  readonly text: string;
  /** Repetir pode resolver. Nas recusas, o caminho é outro e o botão some. */
  readonly retry: boolean;
}

const REFUSED: Record<string, string> = {
  CANCELLATION_SCHEDULED:
    'Sua assinatura está com o cancelamento marcado. Reative a assinatura e depois autorize o Pix Automático.',
  PLAN_CHANGE_SCHEDULED:
    'Há uma mudança de plano marcada. Autorize depois que ela acontecer, ou desfaça a mudança em Conta.',
  PIX_AUTOMATIC_NOT_AVAILABLE:
    'O Pix Automático não está disponível para esta assinatura. Use o cartão ou fale com a gente.',
};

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
      return refusal(REFUSED[code ?? ''] ?? REFUSED['PIX_AUTOMATIC_NOT_AVAILABLE']);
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

/** A volta de "Trocar cartão". Com o Pix em uso, sair sem salvar um cartão mantém o Pix. */
export function cardReturnMessage(
  outcome: string | null | undefined,
  usedPix: boolean,
  owing: boolean,
): { readonly saved: boolean; readonly text: string } {
  if (usedPix && outcome !== 'UPDATED') {
    return { saved: false, text: 'Nenhum cartão novo foi salvo. O Pix Automático continua.' };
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
