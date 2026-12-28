import { HttpErrorResponse } from '@angular/common/http';

import { PENDING_INVITE_TOKEN_KEY } from '../pages/invites/invite-session';
import { parseApiError } from './api-error';
import { MEMBERSHIP_ENDED_ERROR_CODE } from './http-errors.context';
import { INVITE_ONBOARDING_TOKEN_KEY } from './invite-onboarding-token.store';
import type { SessionService } from './session.service';

/** The only proof that the company took the person out: a 403 with this code. */
export function isMembershipEnded(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 403 &&
    parseApiError(error).code === MEMBERSHIP_ENDED_ERROR_CODE
  );
}

/** `/convite` and its steps, open to who has no session. `/convites`, inside the app, is not one. */
export const isInvitePage = (url: string): boolean =>
  /^\/(convite|invite\/accept)(?=[/?#]|$)/.test(url);

/** Ends the session and keeps the invite being accepted: a new login comes back to it. */
export function endSessionKeepingInvite(session: SessionService): void {
  const kept = [PENDING_INVITE_TOKEN_KEY, INVITE_ONBOARDING_TOKEN_KEY].map(
    (key) => [key, session.getItem(key)] as const,
  );
  session.clear();
  for (const [key, value] of kept) if (value !== null) session.setItem(key, value);
}
