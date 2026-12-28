import { EMPTY, Observable, catchError, defer, filter, throwError } from 'rxjs';

import { IMPERSONATION_CLAIM } from './impersonation.context';
import { SessionService } from './session.service';

/**
 * An answer belongs to the session that asked for it. When the session changes on the way (signed
 * out, another person, another company, support in or out) the answer is about someone who is no
 * longer here: it is dropped and the stream completes without a value. A screen that waits for it
 * needs `throwIfEmpty()`.
 *
 * A late ERROR is dropped too when somebody else is signed in, so its handler cannot take the newer
 * session down. With nobody signed in it passes: that is the refusal that ended this session.
 *
 * The session is read on subscribe, so a request chained after a switch asks as the new session.
 */
export function whileSameSession<T>(
  session: SessionService,
  ask: () => Observable<T>,
): Observable<T> {
  return defer(() => {
    const askedBy = sessionIdentity(session);
    const isSame = () => sessionIdentity(session) === askedBy;
    return ask().pipe(
      filter(isSame),
      catchError((error: unknown) =>
        isSame() || !session.getToken() ? throwError(() => error) : EMPTY,
      ),
    );
  });
}

/**
 * Person + company + support session, not the raw token: a token reissued for the same three is the
 * same session. `clears` tells apart the same person who signed out and in again. A token that
 * cannot be read stands for itself, so any change to it counts as another session.
 */
export function sessionIdentity(session: SessionService): string {
  const token = session.getToken();
  return JSON.stringify([session.clears, readIdentity(token) ?? token]);
}

/** The request went out with the session of now: same person, company and support session. */
export function sentByThisSession(session: SessionService, authorization: string | null): boolean {
  const now = session.getToken();
  const sent = authorization?.replace(/^Bearer /, '') ?? null;
  if (!now || !sent) return false;
  return (
    now === sent ||
    JSON.stringify(readIdentity(now) ?? now) === JSON.stringify(readIdentity(sent) ?? sent)
  );
}

function readIdentity(token: string | null): unknown[] | null {
  const claims = tokenIds(token);
  if (typeof claims?.['sub'] !== 'string') return null;
  // `jti` is the id of the support session; it stays the same when the session is extended.
  const support = claims[IMPERSONATION_CLAIM] === true ? (claims['jti'] ?? token) : null;
  return [claims['sub'], claims['companyId'] ?? null, support];
}

/** The claims of a token, for its ids only (ASCII): the bytes are not decoded as UTF-8. */
export function tokenIds(token: string | null): Record<string, unknown> | null {
  try {
    const payload = token?.split('.')[1] ?? '';
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as Record<
      string,
      unknown
    >;
  } catch {
    return null;
  }
}
