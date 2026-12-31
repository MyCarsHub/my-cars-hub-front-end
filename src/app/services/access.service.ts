import { Injectable, inject } from '@angular/core';

import { firstAreaOf } from '../components/sidebar/first-area';
import { TEAM_HOME, homeRouteForRole } from '../utils/home-route';
import { companyRoleLabel } from '../utils/role-labels';
import { inOwnSpace } from './own-space';
import { RouteAccess, TEAM_ROLE, admits } from './route-access';
import { SessionService } from './session.service';
import { StaffAccess, accessSessionVersion, readStaffAccess } from './staff-access-session';
import {
  AccessNeed,
  PermissionAct,
  PermissionArea,
  StaffPermissions,
  act,
  change,
  satisfies,
  see,
} from './staff-permissions';

const NOTHING: StaffPermissions = {};

/**
 * "Can this person see X? Can this person do Y?" The ONLY place that answers. A screen asks here and
 * never reads the role to decide what a person of the team may do.
 *
 * - Owner, manager and the support session: yes to everything, as before. What only the owner does
 *   (billing) is not a permission; it stays with `ROUTE_ACCESS`.
 * - Team (`STAFF`): what the owner gave, from `/auth/me`. Not read yet, or an unknown key: no.
 * - Driver, vehicle owner, unknown role: no. Their screens have their own rules.
 *
 * It hides and explains; the server is who refuses. Plain methods that read the session, so nothing
 * survives a "Sair"; inside a template or a `computed` they follow `accessSessionVersion`.
 */
@Injectable({ providedIn: 'root' })
export class AccessService {
  private readonly session = inject(SessionService);

  canSee(...areas: readonly PermissionArea[]): boolean {
    return this.meets(see(...areas));
  }

  canChange(...areas: readonly PermissionArea[]): boolean {
    return this.meets(change(...areas));
  }

  /** An act with a key of its own: cancel a charge, sell a car, delete a record. */
  can(key: PermissionAct): boolean {
    return this.meets(act(key));
  }

  meets(need: AccessNeed): boolean {
    const role = this.role();
    if (role === 'OWNER' || role === 'MANAGER') return true;
    return role === TEAM_ROLE && satisfies(need, this.permissions());
  }

  /** Does this page open for the person? The same answer for the route and for the menu. */
  admits(access: RouteAccess): boolean {
    const role = this.role();
    if (access.rentedCar && inOwnSpace(this.session)) return false;
    return admits(access, role, role === TEAM_ROLE ? this.permissions() : NOTHING);
  }

  /** The person works in the company with permissions chosen one by one. */
  isTeam(): boolean {
    return this.role() === TEAM_ROLE;
  }

  /** Still without the set of the team: `/auth/me` was not read for this company, or failed. */
  isUnread(): boolean {
    return this.isTeam() && this.staff() === null;
  }

  /** Where the person starts: for the team, the first area of the menu that the set shows. */
  home(): string {
    if (!this.isTeam()) return homeRouteForRole(this.role());
    return firstAreaOf((access) => this.admits(access)) ?? TEAM_HOME;
  }

  /** The role as the person reads it; for the team, the name the owner gave to the access. */
  roleLabel(role: string | null | undefined): string {
    if (!role) return '';
    return (role === TEAM_ROLE && this.isTeam() && this.staff()?.name) || companyRoleLabel(role);
  }

  permissions(): StaffPermissions {
    return this.staff()?.permissions ?? NOTHING;
  }

  private role(): string | null {
    accessSessionVersion();
    return this.session.getCompanyRoleFromToken();
  }

  private staff(): StaffAccess | null {
    accessSessionVersion();
    return readStaffAccess(this.session);
  }
}
