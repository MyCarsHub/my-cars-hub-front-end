export type AccessStatusCode =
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

import { PlanPeriod } from './billing.types';

/**
 * Why a company added through "Adicionar locadora" is locked before its first payment:
 * `AWAITING_PAYMENT` (the person who registered it pays) or `AWAITING_OWNER_PAYMENT` (the
 * invited owner pays). `null`/absent for every other company.
 */
export type AddedCompanyBlockedReason = 'AWAITING_PAYMENT' | 'AWAITING_OWNER_PAYMENT';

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
  /** Added company waiting for its first payment; drives the blocking sheet, not the paywall. */
  blockedReason?: AddedCompanyBlockedReason | null;
}
