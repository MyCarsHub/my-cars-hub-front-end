import type { BillingCycle, PlanResponse } from '../../../types/billing.types';

export interface PlansFacts {
  /** Teste, encerrada, sem plano ou parceria no fim: escolher é assinar. */
  readonly choosing: boolean;
  readonly owing: boolean;
  /** Plano de parceiro marcado para o fim do período pago. */
  readonly partnership: boolean;
  /** Cancelamento marcado. */
  readonly ending: boolean;
  /** Mudança de plano marcada para a renovação. */
  readonly scheduled: boolean;
  readonly canManage: boolean;
  /** O plano em vigor; nulo quando não há ou não foi lido. */
  readonly current: PlanResponse | null;
  readonly cycle: BillingCycle;
  /** O checkout aceita Pix além do cartão. */
  readonly takesPix?: boolean;
  /** Um pagamento está no banco, ou não deu para ler (`planLock`): a frase que trava tudo. */
  readonly hold?: string | null;
}

export interface PlansRule {
  /** Nula quando o plano em vigor não foi lido: aí nada disso é certo. */
  readonly note: string | null;
  /** O servidor recusaria qualquer plano: os botões ficam desligados e a frase diz a saída. */
  readonly locked: boolean;
}

const locked = (note: string): PlansRule => ({ note, locked: true });
const open = (note: string | null): PlansRule => ({ note, locked: false });

/**
 * O que acontece ao tocar num plano, no caso de quem está lendo. Quem paga agora (devendo, teste,
 * grátis) passa pelo checkout e não trava. Depois vem o que o servidor recusa (`PlanChangePolicy`), e
 * por fim o que ele faz. A volta ao gratuito marca o fim E a mudança, e quem desfaz os dois é o
 * Reativar: por isso o fim vem antes da mudança.
 */
export function plansRule(f: PlansFacts): PlansRule {
  if (!f.canManage) return locked('Só o dono da empresa pode mudar de plano.');
  if (f.hold) return locked(f.hold);
  const means = f.takesPix ? 'cartão ou Pix' : 'cartão';
  if (f.owing) return open(`O plano que você escolher é pago agora, com ${means}.`);
  if (f.choosing || (f.current && f.current.price <= 0)) {
    return open(`Pague com ${means}. Cancele quando quiser.`);
  }
  if (f.partnership) {
    return locked(
      'Sua assinatura vira plano de parceiro no fim do período pago. Para mudar isso, fale com a gente.',
    );
  }
  if (f.ending) return locked('Para mudar de plano, reative a assinatura primeiro.');
  if (f.scheduled) return locked('Para escolher outro plano, desfaça antes a mudança marcada.');
  if (!f.current) return open(null);
  if (f.current.period !== f.cycle) {
    const cycle = f.cycle === 'YEARLY' ? 'anual' : 'mensal';
    return open(
      `A mudança para o ${cycle} começa na próxima cobrança. Até lá, seu plano continua igual.`,
    );
  }
  return open('Subir de plano libera as vagas na hora. O valor novo entra na próxima cobrança.');
}
