import { afterEach, beforeEach } from 'vitest';

import { markAccessChanged } from './staff-access-session';

/** Tokens and permission sets for specs. The sets are examples of what a person may have. */

const encode = (payload: Record<string, unknown>): string =>
  btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** A token in the shape the server issues. */
export const jwt = (claims: Record<string, unknown>): string =>
  `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}.sig`;

export type PermissionSet = Readonly<Record<string, string>>;

const NOTHING: PermissionSet = {
  CHARGES: 'NONE',
  EXPENSES: 'NONE',
  PAYOUTS: 'NONE',
  REPORTS: 'NONE',
  FINES: 'NONE',
  VEHICLES: 'NONE',
  DRIVERS: 'NONE',
  RENTALS: 'NONE',
  MAINTENANCE: 'NONE',
  INSPECTIONS: 'NONE',
  NOTES: 'NONE',
  CHARGE_DISCOUNT_CANCEL: 'NONE',
  CHARGE_RETRY: 'NONE',
  FINE_PAID_LOOKUP: 'NONE',
  RENTAL_CANCEL: 'NONE',
  VEHICLE_SELL: 'NONE',
  RECORD_DELETE: 'NONE',
};

/** What the server answers for the two starting points, one custom set and an empty one. */
export const STAFF_SETS = {
  Financeiro: {
    ...NOTHING,
    CHARGES: 'MANAGE',
    EXPENSES: 'MANAGE',
    PAYOUTS: 'MANAGE',
    REPORTS: 'VIEW',
    FINES: 'MANAGE',
    VEHICLES: 'VIEW',
    DRIVERS: 'VIEW',
    RENTALS: 'VIEW',
    MAINTENANCE: 'VIEW',
    INSPECTIONS: 'VIEW',
    NOTES: 'MANAGE',
    CHARGE_DISCOUNT_CANCEL: 'ON',
    CHARGE_RETRY: 'ON',
    FINE_PAID_LOOKUP: 'ON',
  },
  Administrativo: {
    ...NOTHING,
    CHARGES: 'VIEW',
    EXPENSES: 'VIEW',
    PAYOUTS: 'VIEW',
    REPORTS: 'VIEW',
    FINES: 'MANAGE',
    VEHICLES: 'MANAGE',
    DRIVERS: 'MANAGE',
    RENTALS: 'MANAGE',
    MAINTENANCE: 'MANAGE',
    INSPECTIONS: 'MANAGE',
    NOTES: 'MANAGE',
  },
  /** Yard work: no money, no reports, no notes. */
  Oficina: {
    ...NOTHING,
    FINES: 'VIEW',
    VEHICLES: 'VIEW',
    DRIVERS: 'VIEW',
    RENTALS: 'VIEW',
    MAINTENANCE: 'MANAGE',
    INSPECTIONS: 'MANAGE',
  },
  'Sem nada': NOTHING,
} as const satisfies Record<string, PermissionSet>;

export const STAFF_COMPANY = 'company-staff';

export const staffToken = (companyId = STAFF_COMPANY): string =>
  jwt({ sub: 'user-1', role: 'STAFF', companyId });

/** Puts the owner of a company in the session. */
export function signInOwner(): void {
  sessionStorage.setItem('token', jwt({ sub: 'user-1', role: 'OWNER', companyId: 'c1' }));
  markAccessChanged();
}

/** Every test of the spec runs as the owner of a company, unless it signs in someone else. */
export function everyTestAsOwner(): void {
  beforeEach(() => signInOwner());
  afterEach(() => sessionStorage.removeItem('token'));
}

/** Puts a person of the team in the session, with the access already read from `/auth/me`. */
export function signInStaff(
  permissions: Readonly<Record<string, unknown>> | null,
  { name = 'Financeiro', companyId = STAFF_COMPANY } = {},
): void {
  sessionStorage.setItem('token', staffToken(companyId));
  if (permissions) {
    sessionStorage.setItem('staffAccess', JSON.stringify({ companyId, name, permissions }));
  } else {
    sessionStorage.removeItem('staffAccess');
  }
  markAccessChanged();
}
