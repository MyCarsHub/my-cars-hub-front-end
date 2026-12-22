import { Observable, defer, filter } from 'rxjs';

import { SessionService } from './session.service';

/**
 * A reply belongs to the token that asked for it. When the session changes on the way (signed out,
 * another person, another company) it is about someone who is no longer here: it is dropped and the
 * stream completes without a value. A screen that waits for it needs `throwIfEmpty()`.
 *
 * The token is read on subscribe, so a request chained after a switch asks as the new session.
 */
export function whileSameSession<T>(
  session: SessionService,
  ask: () => Observable<T>,
): Observable<T> {
  return defer(() => {
    const askedWith = session.getToken();
    return ask().pipe(filter(() => session.getToken() === askedWith));
  });
}
