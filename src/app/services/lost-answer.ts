import { HttpErrorResponse } from '@angular/common/http';
import { InjectionToken, inject, DOCUMENT } from '@angular/core';

/**
 * The request left and no answer of ours came back (network, proxy, crash): the server may have done
 * it. Whoever asks says that he does not know, and reads the state again; never "nothing happened".
 */
export function lostAnswer(error: unknown): boolean {
  return !(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500;
}

/**
 * The pages the server sends him to: the payment (Checkout), the card (Billing Portal) and an open
 * invoice (`hosted_invoice_url`). Anything else is refused, whatever the answer says.
 */
const PAYMENT_HOSTS: ReadonlySet<string> = new Set([
  'checkout.stripe.com',
  'billing.stripe.com',
  'invoice.stripe.com',
]);

function isPaymentPage(address: string): boolean {
  try {
    const { protocol, host } = new URL(address);
    return protocol === 'https:' && PAYMENT_HOSTS.has(host);
  } catch {
    return false;
  }
}

/** Leaves the app for a page of the payment provider, in this tab. `false` = not a safe address. */
export const LEAVE_TO = new InjectionToken<(url: string) => boolean>('leave.to', {
  providedIn: 'root',
  factory: () => {
    const view = inject(DOCUMENT).defaultView;
    return (url) => {
      if (!view || !isPaymentPage(url)) return false;
      view.location.assign(url);
      return true;
    };
  },
});
