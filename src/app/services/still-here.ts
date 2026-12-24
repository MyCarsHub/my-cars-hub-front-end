import { DestroyRef, inject } from '@angular/core';

import { SessionService } from './session.service';

/**
 * For a save that may outlive its page. Take one at the start of the save (`const here = since()`);
 * `here()` is false once the page is gone or the person changed company, and then the answer is
 * nobody's: no toast, no navigation, no next request. An error is left unclaimed, so the
 * interceptor still tells it.
 */
export function injectStillHere(): () => () => boolean {
  const destroyRef = inject(DestroyRef);
  const session = inject(SessionService);
  return () => {
    const company = session.getItem('selectedCompanyId');
    return () => !destroyRef.destroyed && session.getItem('selectedCompanyId') === company;
  };
}

/**
 * For the rest of a save that goes on after its page is gone (the files still in the queue): `same()`
 * is false once the person signed out or changed company, even if somebody signed in again. What
 * was waiting must not go out with another session.
 */
export function injectSameSession(): () => SameSession {
  const session = inject(SessionService);
  return () => {
    const clears = session.clears;
    const company = session.getItem('selectedCompanyId');
    const signedIn = () => session.clears === clears;
    const moved = () => session.getItem('selectedCompanyId') !== company;
    return Object.assign(() => signedIn() && !moved(), { companyChanged: () => signedIn() && moved() });
  };
}

/** `same()`, and why not: only who is still signed in, in another company, can be told about it. */
export interface SameSession {
  (): boolean;
  companyChanged(): boolean;
}
