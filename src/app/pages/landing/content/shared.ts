import { PLAN_CAPACITY } from '../../../utils/plan-limits';
import type { LandingQuestion } from '../landing-content';
import { PLAN_PRICES } from '../landing-plans';

/** Texto do botão de cadastro, igual em todas as páginas públicas. */
export const START_LABEL = `Testar ${PLAN_PRICES.trialDays} dias grátis`;

export const TRIAL_LIMIT = `até ${PLAN_CAPACITY.TRIAL.vehicles} carros`;

export const NO_CARD_QUESTION: LandingQuestion = {
  title: 'Preciso de cartão para testar?',
  answer: `Não. São ${PLAN_PRICES.trialDays} dias grátis, com ${TRIAL_LIMIT}.`,
};
