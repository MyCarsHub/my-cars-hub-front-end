/**
 * Contract of `/v1/companies/{companyId}/members` (backend `origin/main @ 7d59feb`).
 *
 * Two properties of this contract are deliberate and easy to "fix" wrongly:
 *
 * 1. **There is no `status` field, and that is the backend's decision.** The roster
 *    returns ACTIVE memberships only, so a status column would print the same word on
 *    every row. Whoever is still INVITED shows up in the INVITES screen, which is a
 *    different surface with a different guard. Do not add a situation column here — there
 *    is nothing to put in it.
 * 2. **Only the team changes role.** `PUT /{userId}/access` changes the permissions of a `STAFF`
 *    person and swaps `STAFF` and `MANAGER` (the swap only by the owner). There is still no way to
 *    make an owner, a driver or a vehicle owner out of someone.
 */
import type { AccessSet } from './staff-access-options.types';

/** Roles a membership row may carry. Same vocabulary as the token claim and the invites. */
export type CompanyMemberRole = 'OWNER' | 'MANAGER' | 'STAFF' | 'DRIVER' | 'VEHICLE_OWNER';

/**
 * One row of `GET /v1/companies/{companyId}/members`.
 *
 * `memberSince` is `user_company_role.created_date` and survives a reactivation — the
 * re-invite upsert touches `modify_date`, never `created_date`. So it measures "since when
 * the link exists", not "since when it is active this time". The difference shows up on
 * someone who left and came back.
 */
export interface CompanyMemberResponse {
  userId: string;
  name: string;
  email: string;
  role: CompanyMemberRole;
  memberSince: string;
  /** `STAFF` only: the name of the access and what the person may do. */
  access?: { readonly name: string; readonly permissions: AccessSet } | null;
}
