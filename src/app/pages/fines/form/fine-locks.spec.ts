import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { STAFF_SETS, signInOwner, signInStaff } from '../../../services/staff-access.testing';
import type { Fine } from '../../../types/fine.types';
import { fineLocks } from './fine-locks';

const fine = (over: Partial<Fine> = {}) =>
  ({
    id: 'f1',
    amountCents: 13_016,
    dueDate: '2027-01-10',
    status: 'PENDING',
    driverId: 'd1',
    rental: null,
    paidDate: null,
    ...over,
  }) as unknown as Fine;
const locks = (record: Fine | null) =>
  TestBed.runInInjectionContext(() => fineLocks(signal(record), signal('Ana Souza')));

describe('fineLocks', () => {
  beforeEach(() => sessionStorage.clear());

  it('who changes fines and only sees expenses reads the amount, the due date and the driver', () => {
    signInStaff(STAFF_SETS.Administrativo);
    const can = locks(fine());
    expect(can.money()?.rows.map((r) => r.value.replace(/\s/g, ' '))).toEqual([
      'R$ 130,16',
      '10/01/2027',
    ]);
    expect(can.driver()?.rows).toEqual([{ label: 'Motorista', value: 'Ana Souza' }]);
    expect(can.status()).toBeNull();
    expect(can.statuses()).toEqual(['PENDING', 'CONTESTED']);
  });

  it('a fine already paid keeps its situation', () => {
    signInStaff(STAFF_SETS.Administrativo);
    const { status } = locks(fine({ status: 'PAID', paidDate: '2026-12-20' }));
    expect(status()?.rows.map((r) => r.label)).toEqual(['Situação', 'Data do pagamento']);
  });

  it('who changes charges moves the driver, and still not the amount', () => {
    signInStaff({ ...STAFF_SETS.Administrativo, CHARGES: 'MANAGE' });
    const can = locks(fine());
    expect(can.driver()).toBeNull();
    expect(can.money()).not.toBeNull();
  });

  it('a new fine, the Financeiro and the owner have nothing locked', () => {
    const all = (record: Fine | null) => {
      const can = locks(record);
      return [can.money(), can.status(), can.statuses(), can.driver(), can.rental()];
    };
    const free = [null, null, null, null, null];
    signInStaff(STAFF_SETS.Administrativo);
    expect(all(null)).toEqual(free);
    signInStaff(STAFF_SETS.Financeiro);
    expect(all(fine())).toEqual(free);
    signInOwner();
    expect(all(fine({ status: 'PAID' }))).toEqual(free);
  });
});
