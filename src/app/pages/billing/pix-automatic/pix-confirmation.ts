import type { BillingSummary, PaymentConfirmation } from '../../../types/billing.types';
import type { HeroView } from '../hero-view';

/**
 * O pagamento da última fatura está no banco? Enquanto está, ou enquanto não deu para ler, a página
 * não pede outro pagamento por nenhum caminho: o banco pode estar debitando agora.
 */

/** A confirmação que segura o pagamento; nulo quando não há nada no banco. */
export type PixHold = Exclude<PaymentConfirmation, 'NONE'>;

/** O servidor de antes não manda `paymentConfirmation`: nele, sem ler o Stripe, o estado é `UNKNOWN`. */
export function pixHold(sum: BillingSummary | null): PixHold | null {
  const pix = sum?.pixAutomatic;
  if (!pix) return null;
  const said =
    pix.paymentConfirmation ??
    (pix.paymentInProgress ? 'IN_PROGRESS' : pix.state === 'UNKNOWN' ? 'UNKNOWN' : 'NONE');
  return said === 'NONE' ? null : said;
}

/** Por que os planos estão travados. Trocar cobraria de novo o que o banco talvez já esteja debitando. */
export function planLock(hold: PixHold | null): string | null {
  if (!hold) return null;
  return hold === 'IN_PROGRESS'
    ? 'Seu banco está confirmando um pagamento. Para mudar de plano, espere o resultado: assim você não paga duas vezes.'
    : 'Não conseguimos ler se há um pagamento em confirmação no seu banco. Para mudar de plano, atualize a página e tente de novo.';
}

/** Uma folha de pagar estava aberta quando a leitura trouxe a confirmação, e fechou. */
export function payClosed(hold: PixHold): string {
  return hold === 'IN_PROGRESS'
    ? 'Seu banco está confirmando um pagamento. Espere o resultado antes de pagar de novo.'
    : 'Não conseguimos ler se há um pagamento em confirmação. Espere antes de pagar.';
}

/** "Hoje, 25/12" e o resto ficam; o que afirmava pagamento, recusa ou data de renovação sai. */
export function heldHero(view: HeroView | null, hold: PixHold | null): HeroView | null {
  if (!view || !hold || view.tone === 'paid') return view;
  const confirming = hold === 'IN_PROGRESS';
  if (view.tone === 'ok') return heldActive(view, confirming);
  return view.tone === 'blk' ? heldBlocked(view, confirming) : heldOwing(view, confirming);
}

function heldActive(view: HeroView, confirming: boolean): HeroView {
  const [first, today] = view.timeline.stops;
  const caption = confirming ? 'Renovação em confirmação' : 'Plano ativo';
  return {
    ...view,
    reason: confirming ? 'Seu banco está confirmando a renovação.' : 'Plano ativo.',
    ring: { pct: 100, value: null, unit: null, icon: 'check', caption, sub: '', label: caption },
    timeline: {
      fill: 50,
      stops: [
        { ...first, label: 'Início do período' },
        confirming ? { ...today, label: 'O banco está confirmando' } : today,
        { cls: '', date: 'Depois', label: confirming ? 'Renovação confirmada' : 'Renovação' },
      ],
    },
  };
}

function heldOwing(view: HeroView, confirming: boolean): HeroView {
  const [failed, today, end] = view.timeline.stops;
  const chip = confirming ? 'Em confirmação' : 'Em aberto';
  const deadline = view.ring.value !== null;
  return {
    ...view,
    chip: { cls: 'o', label: chip },
    reason: confirming
      ? 'Seu banco está confirmando o pagamento desta fatura. Espere o resultado antes de pagar de novo.'
      : 'Não conseguimos ler se seu banco está confirmando um pagamento. Espere antes de pagar.',
    ring: deadline
      ? view.ring
      : {
          ...view.ring,
          caption: confirming ? 'Pagamento em confirmação' : 'Fatura em aberto',
          label: chip,
        },
    timeline: {
      ...view.timeline,
      stops: [
        { ...failed, label: 'Fatura em aberto' },
        { ...today, label: confirming ? 'O banco está confirmando' : 'Sem leitura do banco' },
        end,
      ],
    },
  };
}

function heldBlocked(view: HeroView, confirming: boolean): HeroView {
  const [failed, paused, now] = view.timeline.stops;
  return {
    ...view,
    reason: confirming
      ? 'Seu banco está confirmando o pagamento. O acesso volta quando ele confirmar. Seus carros, motoristas e cobranças continuam salvos.'
      : 'Não conseguimos ler se seu banco está confirmando um pagamento. Espere antes de pagar. Seus carros, motoristas e cobranças continuam salvos.',
    timeline: {
      ...view.timeline,
      stops: [
        { ...failed, label: 'Fatura em aberto' },
        paused,
        { ...now, label: confirming ? 'O banco está confirmando' : 'Sem leitura do banco' },
      ],
    },
  };
}
