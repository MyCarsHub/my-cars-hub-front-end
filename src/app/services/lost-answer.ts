import { HttpErrorResponse } from '@angular/common/http';
import { InjectionToken, inject, DOCUMENT } from '@angular/core';

/**
 * The request left and no answer of ours came back (network, proxy, crash): the server may have done
 * it. Whoever asks says that he does not know, and reads the state again; never "nothing happened".
 */
export function lostAnswer(error: unknown): boolean {
  return !(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500;
}

/** Leaves the app for a page of the payment provider, in this tab. `false` = not a safe address. */
export const LEAVE_TO = new InjectionToken<(url: string) => boolean>('leave.to', {
  providedIn: 'root',
  factory: () => {
    const view = inject(DOCUMENT).defaultView;
    return (url) => {
      if (!view || !/^https:\/\//i.test(url)) return false;
      view.location.assign(url);
      return true;
    };
  },
});
