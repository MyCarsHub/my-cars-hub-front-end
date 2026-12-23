import { describe, expect, it } from 'vitest';

import type { RentalChargeDto } from '../../../../types/rental.types';
import { chargeInvoiceLabel } from './charge-invoice-item';

const charge = (extra: Partial<RentalChargeDto> = {}): RentalChargeDto => ({
  id: 'c1', kind: 'RENTAL_PERIOD', amount: 68000, status: 'PENDING', provider: 'ASAAS',
  externalId: null, checkoutUrl: null, paidAt: null, dueDate: '2027-01-18', periodIndex: 1, ...extra,
});
const TODAY = '2027-01-25';

describe('nota no menu da cobrança do aluguel', () => {
  it('vencida ou paga em 2027: Preparar nota', () => {
    expect(chargeInvoiceLabel(charge(), TODAY)).toBe('Preparar nota');
    expect(
      chargeInvoiceLabel(charge({ status: 'PAID', dueDate: '2027-02-01', paidAt: '2027-01-20T12:00:00Z' }), TODAY),
    ).toBe('Preparar nota');
  });

  it('já anotada: o número', () => {
    const invoice = { status: 'ISSUED' as const, noteNumber: '14', issuedOn: '2027-01-12' };
    expect(chargeInvoiceLabel(charge({ invoice }), TODAY)).toBe('Ver nota 14');
  });

  it.each([
    ['ainda vai vencer', { dueDate: '2027-02-01' }],
    ['é de 2026', { dueDate: '2026-12-28' }],
    ['venceu em 2027 e foi paga em 2026', { status: 'PAID' as const, paidAt: '2026-12-30T12:00:00Z' }],
    ['foi cancelada', { status: 'CANCELED' as const }],
    ['é caução', { kind: 'CAUCAO' as const }],
    ['não tem data', { dueDate: null }],
  ])('sem item quando %s', (_why, extra) => {
    expect(chargeInvoiceLabel(charge(extra), TODAY)).toBeNull();
  });
});
