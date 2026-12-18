import { InviteAdditionalCompany } from './add-company.types';

/**
 * Contract of the invite flow:
 * `POST /v1/invites/validate|accept|accept-as-member` and `/v1/invite-onboarding/**`.
 *
 * Distinct from `invite.types.ts`, which describes the admin-side `/v1/invites` CRUD (list,
 * create, resend, cancel). The OLD `/v1/invites/validate/{token}` + `/v1/invites/accept/{token}`
 * client and its types were removed (FIX-0634).
 */

/**
 * Terms version the manager accepts at onboarding step 2.
 *
 * PLACEHOLDER: no endpoint exposes the accepted version yet. The backend compares what we
 * send with its `app.invite.terms-version` property and answers `TERMS_VERSION_MISMATCH` on
 * a difference, so the two must be changed together until an endpoint publishes it.
 */
export const INVITE_TERMS_VERSION = 'v1';

export type InviteValidateState = 'PENDING' | 'EXPIRED' | 'REVOKED' | 'USED';
export type InviteAccountKind = 'NEW' | 'EXISTING';
/**
 * `ADDITIONAL_COMPANY`: the owner invite of a company added through "Adicionar locadora" was
 * accepted (only by `accept-as-member`); the session is already the new company's OWNER.
 */
export type InviteNext =
  | 'MANAGER_ONBOARDING'
  | 'DRIVER_ONBOARDING'
  | 'COMPANY_HOME'
  | 'ADDITIONAL_COMPANY';

export interface InviteValidateResponse {
  state: InviteValidateState;
  companyName: string;
  roleLabel: string;
  inviteeFirstName?: string;
  /** Only present when `state` is PENDING. */
  accountKind?: InviteAccountKind;
  /**
   * The e-mail the invite was sent to, shown in the summary so the invitee sees WHICH account
   * the invite is for. The anonymous route returns it only when `state` is PENDING (null
   * otherwise); it is the one PII field of an otherwise closed key list. How much of the
   * address the backend discloses is the backend's decision and can tighten (see FIX-0801),
   * so the summary row renders only when it is present and the UI must not rely on it being a
   * complete address. The "this tab is already signed in as the invitee" shortcut compares it
   * with the session e-mail, and that comparison only holds when the full address arrives.
   */
  email?: string;
  /** Not in the backend contract; the "Convidado por" row renders only when it shows up. */
  inviterName?: string;
  /**
   * The invited role's code (`VEHICLE_OWNER`, `MANAGER`, `DRIVER`…). Newer than the rest of the
   * contract: an older backend leaves it out, and a missing value reads as "not an owner".
   */
  roleCode?: string;
  /**
   * Owner invite of a company added through "Adicionar locadora"; absent otherwise. Such an
   * invite is never accepted by CPF (`/accept` answers 409 `INVITE_CPF_NOT_ON_FILE`): the owner
   * signs in with Google and accepts with `accept-as-member`.
   */
  additional?: InviteAdditionalCompany | null;
}

export interface InviteAcceptResponse {
  onboardingToken: string;
  role: string;
  roleLabel: string;
  companyName: string;
  next: InviteNext;
}

/**
 * `POST /v1/invites/accept-as-member` answers one of three shapes, told apart by `next`:
 * - `COMPANY_HOME`: the membership is ACTIVE and `accessToken` is the company-scoped session;
 * - `DRIVER_ONBOARDING`: a DRIVER whose registration is still pending got an ONBOARDING
 *   membership and `onboardingToken` (never an access token) to finish CNH and address;
 * - `ADDITIONAL_COMPANY`: owner invite of an added company; `accessToken` is the new company's
 *   OWNER session and `additional` carries the full address.
 */
export interface InviteAcceptAsMemberResponse {
  accessToken?: string;
  onboardingToken?: string;
  role: string;
  roleLabel: string;
  companyName: string;
  next: Extract<InviteNext, 'COMPANY_HOME' | 'DRIVER_ONBOARDING' | 'ADDITIONAL_COMPANY'>;
  /** Only with `next: ADDITIONAL_COMPANY`. */
  additional?: InviteAdditionalCompany | null;
}

export interface InviteOnboardingContext {
  role: string;
  roleLabel: string;
  companyName: string;
  prefill: { name: string; phoneMasked: string };
  identityEditable: boolean;
  /**
   * DRIVER only: the registration is still PENDING_ONBOARDING, so the screen asks for CNH and
   * address. `false` (company completed it meanwhile) or absent on an older backend for a
   * MANAGER. Treated as "does not need" only when the backend says `false` for a DRIVER.
   */
  needsLicense?: boolean;
}

export interface ManagerOnboardingRequest {
  name: string;
  phone: string;
  acceptedTermsVersion: string;
}

export interface ManagerOnboardingResponse {
  accessToken: string;
}

export type DriverLicenseCategory = 'A' | 'B' | 'C' | 'D' | 'E' | 'AB' | 'AC' | 'AD' | 'AE';

/** Same shape as the driver form's address (the backend reuses `AddressDto`). */
export interface DriverOnboardingAddress {
  street: string;
  number: string | null;
  complement: string | null;
  district: string;
  cep: string;
  city: string;
  uf: string;
}

/** `POST /v1/invite-onboarding/driver`. Every field is optional only for a registration the company already completed. */
export interface DriverOnboardingRequest {
  licenseNumber?: string;
  licenseCategory?: DriverLicenseCategory;
  licenseExpiry?: string;
  address?: DriverOnboardingAddress;
  rg?: string;
}

export interface DriverOnboardingResponse {
  accessToken: string;
}
