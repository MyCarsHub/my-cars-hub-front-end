import { signal } from '@angular/core';

import type { NotificationService } from './notification.service';
import type { SessionService } from './session.service';
import { StaffAccessPayload, StaffPermissions, parsePermissions } from './staff-permissions';

/** Code of the 403 of a route outside the person's access. */
export const STAFF_SCOPE_ERROR_CODE = 'STAFF_SCOPE_FORBIDDEN';

/** The server's sentence, also said when a route of the app refuses the person. */
export const STAFF_SCOPE_MESSAGE = 'Seu acesso não permite isso. Fale com o dono da empresa.';

/** Says the sentence once: one page can have many requests refused at the same time. */
export function explainStaffRefusal(notifications: NotificationService): void {
  if (notifications.notifications().some((n) => n.message === STAFF_SCOPE_MESSAGE)) return;
  notifications.push('warning', STAFF_SCOPE_MESSAGE, 10_000);
}

const STAFF_ACCESS_KEY = 'staffAccess';

/** The access of the session changed (read again, or the token was renewed with another role). */
export const accessSessionVersion = signal(0);

export function markAccessChanged(): void {
  accessSessionVersion.update((version) => version + 1);
}

/** The token was renewed because the role moved: whoever mirrors the role reads the session again. */
export const roleRenewals = signal(0);

export interface StaffAccess {
  readonly name: string | null;
  readonly permissions: StaffPermissions;
}

/**
 * Stores the `access` that `/auth/me` answered. The server answers for the company of the TOKEN, so
 * the set is kept with that company: after a switch it does not match and opens nothing.
 */
export function writeStaffAccess(
  session: SessionService,
  access: StaffAccessPayload | null | undefined,
): void {
  const companyId = access ? session.getCompanyIdFromToken() : null;
  const next =
    access && companyId
      ? JSON.stringify({ companyId, name: access.name, permissions: access.permissions })
      : null;
  if ((session.getItem(STAFF_ACCESS_KEY) ?? null) === next) return;
  if (next === null) session.removeItem(STAFF_ACCESS_KEY);
  else session.setItem(STAFF_ACCESS_KEY, next);
  markAccessChanged();
}

/** The access of the token's company, or `null` when it was not read (which is not "everything"). */
export function readStaffAccess(session: SessionService): StaffAccess | null {
  const raw = session.getItem(STAFF_ACCESS_KEY);
  const companyId = raw ? session.getCompanyIdFromToken() : null;
  if (!raw || !companyId) return null;
  try {
    const stored = JSON.parse(raw) as {
      companyId?: unknown;
      name?: unknown;
      permissions?: unknown;
    };
    if (stored.companyId !== companyId) return null;
    return {
      name: typeof stored.name === 'string' && stored.name.trim() ? stored.name.trim() : null,
      permissions: parsePermissions(stored.permissions),
    };
  } catch {
    return null;
  }
}
