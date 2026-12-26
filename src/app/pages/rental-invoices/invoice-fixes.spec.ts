import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { STAFF_SETS, signInOwner, signInStaff } from '../../services/staff-access.testing';
import type { RentalInvoiceItem } from '../../types/rental-invoice.types';
import { invoiceFixes } from './invoice-fixes';

const ITEM = {
  chargeId: 'c1',
  driver: { id: 'd1', name: 'Pessoa Exemplo', maskedDocument: null },
  vehicle: { id: 'v1', name: null, year: null, plate: 'TST1A11', thirdParty: false },
} as unknown as RentalInvoiceItem;

/** What is missing for the note is said to everybody; the way to fix it, to who may. */
describe('invoiceFixes', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({});
  });

  const notice = () => TestBed.runInInjectionContext(() => invoiceFixes())(ITEM, ['DRIVER_ADDRESS']);

  it('who only sees drivers reads what is missing, without the link', () => {
    signInStaff({ ...STAFF_SETS.Financeiro, DRIVERS: 'VIEW' });
    expect(notice()?.link).toBeNull();
    expect(notice()?.text).toContain('Falta o endereço');
  });

  it.each([null, { ...STAFF_SETS.Financeiro, DRIVERS: 'MANAGE' }])(
    'the owner and who changes drivers keep the link',
    (set) => {
      if (set) signInStaff(set);
      else signInOwner();
      expect(notice()?.link).not.toBeNull();
    },
  );
});
