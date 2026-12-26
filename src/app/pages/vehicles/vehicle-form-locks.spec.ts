import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { STAFF_SETS, signInOwner, signInStaff } from '../../services/staff-access.testing';
import { vehicleFormLocks } from './vehicle-form-locks';

const locks = (car?: { purchasePrice: number | null; documentOwnerIsCompany: boolean }) => {
  const made = TestBed.runInInjectionContext(() => vehicleFormLocks());
  if (car) made.hold(car);
  return [made.price()?.rows[0].value.replace(/\s/g, ' ') ?? null, made.owner()?.rows[0].value ?? null];
};
const car = { purchasePrice: 7_200_000, documentOwnerIsCompany: false };

describe('vehicleFormLocks', () => {
  beforeEach(() => sessionStorage.clear());

  it('a stored car: the amount asks for expenses and the owner for payouts', () => {
    signInStaff(STAFF_SETS.Administrativo);
    expect(locks(car)).toEqual(['R$ 72.000,00', 'De outra pessoa ou empresa']);
    expect(locks({ purchasePrice: null, documentOwnerIsCompany: true })).toEqual([
      'Não informado',
      'Da minha empresa',
    ]);
    signInStaff({ ...STAFF_SETS.Administrativo, EXPENSES: 'MANAGE' });
    expect(locks(car)).toEqual([null, 'De outra pessoa ou empresa']);
  });

  it('an amount this access does not see is not told as missing', () => {
    signInStaff(STAFF_SETS.Oficina);
    expect(locks({ purchasePrice: undefined as unknown as null, documentOwnerIsCompany: true })[0]).toBe(
      'Seu acesso não mostra',
    );
  });

  it('a new car and the owner have nothing locked', () => {
    signInStaff(STAFF_SETS.Administrativo);
    expect(locks()).toEqual([null, null]);
    signInOwner();
    expect(locks(car)).toEqual([null, null]);
  });
});
