import type { BillingInvoice } from '../types/billing.types';

/** A server without `serviceInvoiceState` only says that there is no note, not which of the two it is. */
const EITHER = 'Nota fiscal cancelada ou ainda não emitida';

/**
 * What one invoice of MyCarsHub says about its service invoice (nota fiscal), for the driver's plan
 * and for Assinatura. `null` = nothing to say: not paid, or paid with nothing to charge.
 */
export function serviceInvoiceNote(
  invoice: Pick<
    BillingInvoice,
    'status' | 'amountCents' | 'serviceInvoiceAvailable' | 'serviceInvoiceState'
  >,
): string | null {
  if (invoice.serviceInvoiceAvailable) return 'Nota fiscal pronta';
  if (invoice.status !== 'PAID' || invoice.amountCents <= 0) return null;
  switch (invoice.serviceInvoiceState) {
    case 'CANCELLED':
      return 'Nota fiscal cancelada';
    case 'NOT_ISSUED':
      return 'Nota fiscal ainda não emitida';
    default:
      return EITHER;
  }
}
