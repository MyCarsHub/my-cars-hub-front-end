import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { markFeaturesChanged } from '../../../../services/features-session';
import type { RentalChargeDto } from '../../../../types/rental.types';
import { ChargeInvoiceItem, chargeInvoiceLabel } from './charge-invoice-item';

const charge = (extra: Partial<RentalChargeDto> = {}): RentalChargeDto => ({
  id: 'c1',
  kind: 'RENTAL_PERIOD',
  amount: 68000,
  status: 'PENDING',
  provider: 'ASAAS',
  externalId: null,
  checkoutUrl: null,
  paidAt: null,
  dueDate: '2027-01-18',
  periodIndex: 1,
  ...extra,
});
const TODAY = '2027-01-25';

describe('nota no menu da cobrança do aluguel', () => {
  it('vencida ou paga em 2027: Preparar nota', () => {
    expect(chargeInvoiceLabel(charge(), TODAY)).toBe('Preparar nota');
    expect(
      chargeInvoiceLabel(
        charge({ status: 'PAID', dueDate: '2027-02-01', paidAt: '2027-01-20T12:00:00Z' }),
        TODAY,
      ),
    ).toBe('Preparar nota');
  });

  it.each([
    ['paga e depois devolvida', { status: 'REFUNDED' as const, paidAt: '2027-01-18T12:00:00Z' }],
    ['paga e depois dispensada', { status: 'RELEASED' as const, paidAt: '2027-01-18T12:00:00Z' }],
    ['emitida, com falha, e vencida', { status: 'FAILED' as const, externalId: 'pay_1' }],
  ])('está na página, então tem o item: %s', (_why, extra) => {
    expect(chargeInvoiceLabel(charge(extra), TODAY)).toBe('Preparar nota');
  });

  it('já anotada: o número', () => {
    const invoice = { status: 'ISSUED' as const, noteNumber: '14', issuedOn: '2027-01-12' };
    expect(chargeInvoiceLabel(charge({ invoice }), TODAY)).toBe('Ver nota 14');
  });

  it.each([
    ['ainda vai vencer', { dueDate: '2027-02-01' }],
    ['é de 2026', { dueDate: '2026-12-28' }],
    [
      'venceu em 2027 e foi paga em 2026',
      { status: 'PAID' as const, paidAt: '2026-12-30T12:00:00Z' },
    ],
    ['foi cancelada', { status: 'CANCELED' as const }],
    ['foi devolvida sem ter sido paga', { status: 'REFUNDED' as const }],
    ['foi dispensada sem pagamento', { status: 'RELEASED' as const }],
    ['nunca chegou a ser emitida', { status: 'FAILED' as const }],
    ['é caução', { kind: 'CAUCAO' as const }],
    ['não tem data', { dueDate: null }],
  ])('sem item quando %s', (_why, extra) => {
    expect(chargeInvoiceLabel(charge(extra), TODAY)).toBeNull();
  });

  describe('no menu', () => {
    afterEach(() => sessionStorage.clear());

    function link(features: string[], role = 'OWNER'): HTMLAnchorElement | null {
      const part = (v: object) => btoa(JSON.stringify(v));
      sessionStorage.setItem('token', `${part({ alg: 'none' })}.${part({ role })}.x`);
      sessionStorage.setItem('features', JSON.stringify(features));
      markFeaturesChanged();
      TestBed.configureTestingModule({ providers: [provideRouter([])] });
      const fixture = TestBed.createComponent(ChargeInvoiceItem);
      const invoice = { status: 'ISSUED' as const, noteNumber: '14', issuedOn: '2027-01-12' };
      fixture.componentRef.setInput('charge', charge({ invoice }));
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector('a');
    }

    it('com as duas chaves, leva à nota da cobrança', () => {
      const a = link(['RENTAL_INVOICES', 'NEW_INTERFACE']);
      expect(a?.textContent).toContain('Ver nota 14');
      expect(a?.getAttribute('href')).toBe('/notas-do-aluguel?nota=c1');
    });

    it('sem uma das chaves, ou para o motorista, não existe', () => {
      expect(link(['RENTAL_INVOICES'])).toBeNull();
      TestBed.resetTestingModule();
      expect(link(['NEW_INTERFACE'])).toBeNull();
      TestBed.resetTestingModule();
      expect(link(['RENTAL_INVOICES', 'NEW_INTERFACE'], 'DRIVER')).toBeNull();
    });
  });
});
