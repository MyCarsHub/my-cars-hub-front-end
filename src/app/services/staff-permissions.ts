/**
 * What a person of the team (`STAFF`) may do in one company: the catalog of keys that exist and the
 * way a need is written. WHO has each key is data of the person (`access` of `/auth/me`), never code:
 * no list of permissions by role lives here, not even for "Financeiro" and "Administrativo".
 *
 * No dependencies on purpose: the route guard, the menu and the interceptor are in the initial bundle.
 */
export const PERMISSION_AREAS = [
  'CHARGES',
  'EXPENSES',
  'PAYOUTS',
  'REPORTS',
  'FINES',
  'VEHICLES',
  'DRIVERS',
  'RENTALS',
  'MAINTENANCE',
  'INSPECTIONS',
  'NOTES',
] as const;

/** Acts with a key of their own: on or off, whatever the level of the area. */
export const PERMISSION_ACTS = [
  'CHARGE_DISCOUNT_CANCEL',
  'CHARGE_RETRY',
  'FINE_PAID_LOOKUP',
  'RENTAL_CANCEL',
  'VEHICLE_SELL',
  'RECORD_DELETE',
] as const;

export type PermissionArea = (typeof PERMISSION_AREAS)[number];
export type PermissionAct = (typeof PERMISSION_ACTS)[number];
type AreaLevel = 'VIEW' | 'MANAGE';

/** Only what was granted. A key that is missing here is a permission the person does not have. */
export type StaffPermissions = Readonly<
  Partial<Record<PermissionArea, AreaLevel>> & Partial<Record<PermissionAct, 'ON'>>
>;

/** `access` of `/auth/me`, still untrusted: a newer server may send keys this app does not know. */
export interface StaffAccessPayload {
  name?: string | null;
  permissions?: Readonly<Record<string, unknown>> | null;
}

/** Unknown key, unknown level or a level of the wrong kind grants nothing. */
export function parsePermissions(raw: unknown): StaffPermissions {
  if (typeof raw !== 'object' || raw === null) return {};
  const sent = raw as Record<string, unknown>;
  const granted: Partial<Record<PermissionArea | PermissionAct, AreaLevel | 'ON'>> = {};
  for (const area of PERMISSION_AREAS) {
    const level = Object.hasOwn(sent, area) ? sent[area] : null;
    if (level === 'VIEW' || level === 'MANAGE') granted[area] = level;
  }
  for (const act of PERMISSION_ACTS) {
    if (Object.hasOwn(sent, act) && sent[act] === 'ON') granted[act] = 'ON';
  }
  return granted as StaffPermissions;
}

type Grant = readonly [key: PermissionArea | PermissionAct, level: AreaLevel | 'ON'];

/** What a page or an action asks: one of the alternatives, with every grant of it. */
export interface AccessNeed {
  readonly anyOf: readonly (readonly Grant[])[];
}

/** To read all of these areas. */
export const see = (...areas: readonly PermissionArea[]): AccessNeed => ({
  anyOf: [areas.map((area): Grant => [area, 'VIEW'])],
});

/** To create and change in all of these areas. */
export const change = (...areas: readonly PermissionArea[]): AccessNeed => ({
  anyOf: [areas.map((area): Grant => [area, 'MANAGE'])],
});

export const act = (key: PermissionAct): AccessNeed => ({ anyOf: [[[key, 'ON']]] });

export const either = (...needs: readonly AccessNeed[]): AccessNeed => ({
  anyOf: needs.flatMap((need) => need.anyOf),
});

export const both = (a: AccessNeed, b: AccessNeed): AccessNeed => ({
  anyOf: a.anyOf.flatMap((left) => b.anyOf.map((right) => [...left, ...right])),
});

/** A need that asks for nothing is a mistake, not an open door. */
export function satisfies(need: AccessNeed, has: StaffPermissions): boolean {
  return need.anyOf.some(
    (grants) =>
      grants.length > 0 &&
      grants.every(
        ([key, level]) => has[key] === level || (level === 'VIEW' && has[key] === 'MANAGE'),
      ),
  );
}
