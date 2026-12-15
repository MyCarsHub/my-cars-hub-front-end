import { progressDone as countDone } from '../../../components/core/step-progress/progress';

export {
  createProgress,
  type CreateProgress,
  type ProgressSegment,
} from '../../../components/core/step-progress/progress';

/** A barra de etapas do Novo aluguel: 8 cards, na ordem da página. */
export const CREATE_CARDS = [
  'Motorista e veículo',
  'Período',
  'Caução',
  'Cobranças',
  'Condições de pagamento',
  'Contrato',
  'Como cobrar',
  'Observações',
] as const;

/** Cards sem campo obrigatório (Contrato, Cobrança, Observações): prontos desde o início. */
export const OPTIONAL_CARDS: ReadonlySet<number> = new Set([5, 6, 7]);

/**
 * O que a barra conta como feito. Um card sem obrigatório só conta quando todos os de cima
 * estão prontos: senão a barra abriria em 37% sem o usuário ter feito nada (as pranchas abrem
 * em 0%). O "Faltam N coisas" continua lendo o `complete` de cada card.
 */
export function progressDone(complete: readonly boolean[], optional: ReadonlySet<number> = OPTIONAL_CARDS): boolean[] {
  return countDone(complete, optional);
}
