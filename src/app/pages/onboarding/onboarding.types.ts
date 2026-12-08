export interface OnboardingData {
  name?: string;
  cpf?: string;
  phoneNumber?: string;
  companyName?: string;
  hasCnpj?: boolean;
  cnpj?: string;
  plan?: string;
}

export interface OnboardingState {
  step: number;
  isCompleted: boolean;
  data: OnboardingData;
  /**
   * Name of the user's Google account, for the name prefill and the "Veio da sua conta
   * Google." hint. `null` when the account has no Google identity or no name: then the field
   * starts empty and nothing claims Google. Never stored in `data`; it only becomes the
   * user's name if they keep it and the form sends it as `data.name`.
   */
  googleName?: string | null;
}

export interface OnboardingStepPayload {
  step: number;
  data: OnboardingData;
}

/**
 * The one path the product shows everywhere, with the same names and the same count
 * ("Passo X de 4"): canvas "Onboarding: passos unificados (07/12)". The onboarding screen is
 * step 1 ("Criar sua conta"); its welcome screen already points at step 2.
 */
export const JOURNEY_STEPS = [
  'Criar sua conta',
  'Cadastrar o 1º carro',
  'Cadastrar o 1º motorista',
  'Criar o 1º aluguel',
] as const;

export const JOURNEY_TOTAL = JOURNEY_STEPS.length;

/**
 * `step` sent with the single `POST /onboarding/step` of the merged screen. The screen
 * carries what the old steps 1 (personal), 2 (company) and 3 (CNPJ) carried, so it is saved
 * as step 3: the same number the last data step always wrote, which keeps the stored row
 * readable by anything that still reasons in the old numbering.
 */
export const ACCOUNT_STEP = 3;
