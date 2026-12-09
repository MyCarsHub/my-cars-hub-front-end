import { AddCompanyOwnership, AddCompanyPayer } from '../../types/add-company.types';

export type AddCompanyStepKey = 'ownership' | 'data' | 'email' | 'plan' | 'planPayer' | 'payment';

/** Name of each step under the bar (canvas v2, "Passo X de N" row). */
export const ADD_COMPANY_STEP_TITLES: Readonly<Record<AddCompanyStepKey, string>> = {
  ownership: 'Sua ou de outra pessoa',
  data: 'Dados da locadora',
  email: 'E-mail do dono',
  plan: 'Plano',
  planPayer: 'Plano e quem paga',
  payment: 'Pagamento',
};

/**
 * The path, by the owner's table (canvas v2, 08/12):
 * - É minha: 4 steps (ownership, data, plan, payment);
 * - De outra pessoa, eu pago: 5 (ownership, data, owner e-mail, plan and payer, payment);
 * - De outra pessoa, o dono paga: the first 4; step 4 sends the invite.
 *
 * Before the payer is chosen, "de outra pessoa" counts 5 (the canvas' step 1); before the
 * ownership is chosen, the shorter path. The total changes mid-flow when the payer changes:
 * accepted by the owner.
 */
export function addCompanySteps(
  ownership: AddCompanyOwnership | null,
  payer: AddCompanyPayer | null,
): readonly AddCompanyStepKey[] {
  if (ownership !== 'THIRD_PARTY') return ['ownership', 'data', 'plan', 'payment'];
  if (payer === 'OWNER') return ['ownership', 'data', 'email', 'planPayer'];
  return ['ownership', 'data', 'email', 'planPayer', 'payment'];
}
