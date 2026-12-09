export type AccessStatusCode =
  | 'PARTNER'
  | 'TRIAL_ACTIVE'
  | 'TRIAL_EXPIRED'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'BLOCKED'
  | 'NO_SUBSCRIPTION';

export type BlockReason =
  | 'TRIAL_EXPIRED'
  | 'PAYMENT_FAILED'
  | 'PAST_DUE'
  | 'CANCELED'
  | 'SUBSCRIPTION_CANCELED'
  | 'NO_SUBSCRIPTION';

import { PartnerPlanInfo, PlanPeriod } from './billing.types';

export interface AccessStatusPlan {
  id: string;
  code: string;
  name: string;
  period: PlanPeriod;
  price: number;
  /** Teto EFETIVO: plano + bônus de veículos que vale agora (01/12/2026). */
  maxVehicles: number | null;
  maxDrivers: number | null;
}

export interface AccessStatus {
  status: AccessStatusCode;
  trialEndsAt: string | null;
  graceEndsAt: string | null;
  plan: AccessStatusPlan | null;
  blocked: boolean;
  reason: BlockReason | null;
  /** A empresa é parceira (08/12/2026); nulo/ausente = não é. */
  partner?: PartnerPlanInfo | null;
}
