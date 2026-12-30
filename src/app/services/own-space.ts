import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import type { UserCompanies } from '../types/user-companies';
import { homeRouteForRole } from '../utils/home-route';
import { SessionService } from './session.service';

/** How the product calls the driver who works with his own car. */
export const OWN_SPACE_LABEL = 'Motorista, carro próprio';

function storedCompanies(session: SessionService): readonly UserCompanies[] {
  try {
    const list: unknown = JSON.parse(session.getItem('userCompanies') ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** The spaces of `userCompanies` that belong to a driver, not to a rental company. */
export function personalSpaces(session: SessionService): readonly string[] {
  return storedCompanies(session)
    .filter((c) => c.kind === 'PERSONAL')
    .map((c) => c.companyId);
}

/**
 * Puts in the stored list the kind that the server answered for each company: a list kept from
 * before the kind existed made the driver with his own car count as invited until a new login. The
 * rest of the list stays, because an answer can come without a company just created. Says if it changed.
 */
export function writeKinds(session: SessionService, answered: readonly UserCompanies[]): boolean {
  const kinds = new Map(answered.map((c) => [c.companyId, c.kind]));
  let changed = false;
  const next = storedCompanies(session).map((company) => {
    const kind = kinds.get(company.companyId);
    if (!kind || kind === company.kind) return company;
    changed = true;
    return { ...company, kind };
  });
  if (changed) session.setItem('userCompanies', JSON.stringify(next));
  return changed;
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
