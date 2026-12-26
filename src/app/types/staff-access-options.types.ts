/**
 * `GET /v1/companies/{companyId}/members/access-options`: what can be given to a person of the team
 * and the sets the screen starts from. The front keeps no copy of it: a new key shows up here first.
 */
export type AccessLevel = 'NONE' | 'VIEW' | 'MANAGE' | 'ON';

/** Every key of the catalog and its level. */
export type AccessSet = Readonly<Record<string, AccessLevel>>;

export interface AccessOption {
  readonly key: string;
  readonly name: string;
  /** An act that is on or off, instead of an area with levels. */
  readonly action: boolean;
  /** The area an act needs at `MANAGE`. `null` in an area, and in the act that has no area. */
  readonly area: string | null;
  /** From the least to the most. An area that is always seen has no `NONE` here. */
  readonly levels: readonly AccessLevel[];
  /** By level, the areas the person must see to have it. A level that asks for nothing is absent. */
  readonly mustSee: Readonly<Partial<Record<AccessLevel, readonly string[]>>>;
}

export interface AccessStartingPoint {
  readonly name: string;
  readonly permissions: AccessSet;
}

export interface AccessOptions {
  readonly permissions: readonly AccessOption[];
  readonly startingPoints: readonly AccessStartingPoint[];
}

/** The access as it is given, in the invite and in the change. */
export interface GivenAccess {
  readonly accessName: string;
  readonly permissions: AccessSet;
}

/** Body of `PUT /v1/companies/{companyId}/members/{userId}/access`. */
export type ChangeMemberAccessRequest =
  ({ readonly role: 'STAFF' } & GivenAccess) | { readonly role: 'MANAGER' };
