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

/**
 * Why a company added through "Adicionar locadora" is locked before its first payment:
 * `AWAITING_PAYMENT` (the person who registered it pays) or `AWAITING_OWNER_PAYMENT` (the
 * invited owner pays). `null`/absent for every other company.
 */
export type AddedCompanyBlockedReason = 'AWAITING_PAYMENT' | 'AWAITING_OWNER_PAYMENT';

/**
 * `additional` of access-status for an added company waiting for its 1st payment. The invite
 * fields (`ownerEmail`, dates, `ownerDeclined`) only with `blockedReason = AWAITING_OWNER_PAYMENT`;
 * `viewerPays` and `payerName` with either reason.
 * `ownerEmail` comes whole only to the person who registered the company; every other member
 * gets it masked ("jo***@rotasul.com.br"). Dates are local ISO without zone.
 */
export interface AddedCompanyAwaitingOwner {
  ownerEmail?: string | null;
  inviteSentAt?: string | null;
  inviteExpiresAt?: string | null;
  /** The owner refused: the creator should fix the e-mail (a resend answers 409). */
  ownerDeclined?: boolean;
  /**
   * The person reading is the one who pays (only they get a checkout; anyone else gets 404).
   * Absent on a backend that does not send it yet: the sheet then infers it.
   */
  viewerPays?: boolean;
  /** Who pays, for "Aguardando o pagamento por …". */
  payerName?: string | null;
}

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
  /** Only while an added company waits for its 1st payment (`blockedReason` set). */
  additional?: AddedCompanyAwaitingOwner | null;
  /** A empresa é parceira (08/12/2026); nulo/ausente = não é. */
  partner?: PartnerPlanInfo | null;
}
