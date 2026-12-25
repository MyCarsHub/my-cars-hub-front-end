import type { BillingCycle, PlanResponse } from '../../../types/billing.types';

export interface PlansNoteFacts {
  /** Teste, encerrada, sem plano ou parceria no fim: escolher é assinar. */
  readonly choosing: boolean;
  readonly owing: boolean;
  /** Cancelamento marcado. */
  readonly ending: boolean;
  /** Mudança de plano marcada para a renovação. */
  readonly scheduled: boolean;
  readonly canManage: boolean;
  /** O plano em vigor; nulo quando não há ou não foi lido. */
  readonly current: PlanResponse | null;
  readonly cycle: BillingCycle;
}

/**
 * A frase embaixo dos planos: o que acontece ao tocar num deles, no caso de quem está lendo. Segue a
 * mesma ordem de decisão do servidor (`PlanChangePolicy`): o que ele recusa vem antes do que ele
 * faz. Nula quando o plano em vigor não foi lido, porque aí nada disso é certo.
 */
export function plansNote(f: PlansNoteFacts): string | null {
  if (!f.canManage) return 'Só o dono da empresa pode mudar de plano.';
  if (f.owing) return 'O plano que você escolher é pago agora, com cartão.';
  if (f.choosing || (f.current && f.current.price <= 0)) {
    return 'Pague com cartão. Cancele quando quiser.';
  }
  if (f.scheduled) return 'Para escolher outro plano, desfaça antes a mudança marcada.';
  if (f.ending) return 'Para mudar de plano, reative a assinatura primeiro.';
  if (!f.current) return null;
  if (f.current.period !== f.cycle) {
    const cycle = f.cycle === 'YEARLY' ? 'anual' : 'mensal';
    return `A mudança para o ${cycle} começa na próxima cobrança. Até lá, seu plano continua igual.`;
  }
  return 'Subir de plano libera as vagas na hora. O valor novo entra na próxima cobrança.';
}
