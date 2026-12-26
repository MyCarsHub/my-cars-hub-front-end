import { PLAN_CAPACITY } from '../../../utils/plan-limits';
import { SIGNUP_QUERY } from '../../google-login/login-mode';
import type { LandingQuestion, LandingStartLink } from '../landing-content';
import { PLAN_PRICES } from '../landing-plans';

/** Texto do botão de cadastro, igual nas páginas da locadora. */
export const START_LABEL = `Testar ${PLAN_PRICES.trialDays} dias grátis`;
export const RENTAL_START: LandingStartLink = { label: START_LABEL, query: SIGNUP_QUERY };

export const TRIAL_LIMIT = `até ${PLAN_CAPACITY.TRIAL.vehicles} carros`;

export const NO_CARD_QUESTION: LandingQuestion = {
  title: 'Preciso de cartão para testar?',
  answer: `Não. São ${PLAN_PRICES.trialDays} dias grátis, com ${TRIAL_LIMIT}.`,
};
