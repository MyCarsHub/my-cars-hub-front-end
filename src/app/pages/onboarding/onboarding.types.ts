import { LicenseCategory } from '../../types/driver.types';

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
 * `step` sent with the single `POST /onboarding/step` of the merged screen. The screen
 * carries what the old steps 1 (personal), 2 (company) and 3 (CNPJ) carried, so it is saved
 * as step 3: the same number the last data step always wrote, which keeps the stored row
 * readable by anything that still reasons in the old numbering.
 */
export const ACCOUNT_STEP = 3;

/**
 * Motorista independente — corpo de `POST /onboarding/driver/finish` (passo "Seus dados").
 * CPF e telefone vão só com dígitos; a validade da CNH em `AAAA-MM-DD`.
 */
export interface DriverOnboardingPayload {
  name: string;
  cpf: string;
  phone: string;
  licenseNumber: string;
  licenseCategory: LicenseCategory;
  licenseExpiry: string;
}
