import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import type { UserCompanies } from '../types/user-companies';
import { homeRouteForRole } from '../utils/home-route';
import { SessionService } from './session.service';

/** How the product calls the driver who works with his own car. */
export const OWN_SPACE_LABEL = 'Motorista, carro próprio';

/** The spaces of `userCompanies` that belong to a driver, not to a rental company. */
export function personalSpaces(session: SessionService): readonly string[] {
  try {
    const list: unknown = JSON.parse(session.getItem('userCompanies') ?? '[]');
    return Array.isArray(list)
      ? (list as UserCompanies[]).filter((c) => c.kind === 'PERSONAL').map((c) => c.companyId)
      : [];
  } catch {
    return [];
  }
}

/**
 * Is the session in the driver's OWN space? The role is the same `DRIVER` of who was invited by a
 * rental company; what tells them apart is `companies.kind` of the company in the token. Only for
 * the interface: the server reads the kind from the database (`PERSONAL_SPACE_ONLY`).
 */
export function inOwnSpace(session: SessionService): boolean {
  const own = personalSpaces(session);
  if (!own.length || session.getCompanyRoleFromToken() !== 'DRIVER') return false;
  const id = session.getCompanyIdFromToken();
  return id !== null && own.includes(id);
}

/** The pages of the own car. The driver invited by a rental company goes to his panel, as today. */
export const ownSpaceGuard: CanActivateFn = () =>
  inOwnSpace(inject(SessionService)) || inject(Router).createUrlTree([homeRouteForRole('DRIVER')]);
