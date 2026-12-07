/**
 * Selos, nível e checklist "Comece por aqui" da locadora (canvas "Onboarding: selos exclusivos
 * e onde aparecem", 07/12). Contrato de `GET /v1/companies/me/achievements` e
 * `GET /v1/driver/company-badge`.
 */

export type CompanyLevelCode = 'STARTER' | 'ACTIVE' | 'FEATURED';

/** Passos que vêm da API. O "Criar sua conta" (sempre feito) é posto na frente pela tela. */
export type ChecklistStepCode = 'FIRST_VEHICLE' | 'FIRST_DRIVER' | 'FIRST_RENTAL';

/** Lembretes "Quando puder": fora da barra de etapas, nunca bloqueiam. */
export type ReminderCode = 'AUTO_CHARGE' | 'COMPANY_PROFILE';

export type SealCode =
  | 'FIRST_VEHICLE'
  | 'AUTO_CHARGE'
  | 'FIRST_RENTAL'
  | 'TEN_RENTALS'
  | 'INSPECTIONS_ON_TIME'
  | 'MONTH_NO_OVERDUE';

export interface CompanyLevelNext {
  code: CompanyLevelCode;
  name: string;
  missingSeals: string[];
}

export interface CompanyLevel {
  code: CompanyLevelCode;
  name: string;
  next: CompanyLevelNext | null;
}

export interface ChecklistStep {
  code: ChecklistStepCode;
  done: boolean;
}

export interface ChecklistReminder {
  code: ReminderCode;
  done: boolean;
}

export interface SealProgress {
  current: number;
  target: number;
}

export interface Seal {
  code: SealCode;
  earned: boolean;
  earnedAt: string | null;
  progress: SealProgress | null;
}

export interface CompanyAchievements {
  level: CompanyLevel;
  checklist: { steps: ChecklistStep[]; completed: boolean };
  reminders: ChecklistReminder[];
  seals: Seal[];
}

export interface DriverCompanyBadge {
  companyName: string;
  verified: boolean;
}
