import { describe, expect, it } from 'vitest';

import { httpsLink } from './https-link';
import { serviceInvoiceNote } from './service-invoice-note';

const PAID = { status: 'PAID', amountCents: 2990 };

describe('serviceInvoiceNote', () => {
  it.each([
    [{ serviceInvoiceAvailable: true, serviceInvoiceState: 'AVAILABLE' }, 'Nota fiscal pronta'],
    [{ serviceInvoiceState: 'NOT_ISSUED' }, 'Nota fiscal ainda não emitida'],
    [{ serviceInvoiceState: 'CANCELLED' }, 'Nota fiscal cancelada'],
    [{}, 'Nota fiscal cancelada ou ainda não emitida'],
    [{ serviceInvoiceState: 'NEW_ONE' }, 'Nota fiscal cancelada ou ainda não emitida'],
    [{ status: 'OPEN', serviceInvoiceState: 'NOT_ISSUED' }, null],
    [{ amountCents: 0 }, null],
    [{ amountCents: 0, serviceInvoiceState: 'NOT_ISSUED' }, null],
  ])('%o says %s', (over, said) => {
    expect(serviceInvoiceNote({ ...PAID, ...over })).toBe(said);
  });
});

describe('httpsLink', () => {
  it('lets only https through', () => {
    expect(httpsLink('https://pay.example.test/1')).toBe('https://pay.example.test/1');
    for (const bad of ['http://pay.example.test', 'javascript:alert(1)', '/fatura', '', null]) {
      expect(httpsLink(bad)).toBeNull();
    }
  });
});
