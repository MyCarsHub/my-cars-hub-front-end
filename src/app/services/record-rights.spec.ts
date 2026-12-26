import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { recordRights } from './record-rights';
import { rowAmounts } from './row-amounts';
import { PermissionSet, STAFF_SETS, jwt, signInOwner, signInStaff } from './staff-access.testing';

beforeEach(() => sessionStorage.clear());
const rights = (area: Parameters<typeof recordRights>[0]) => {
  const can = TestBed.runInInjectionContext(() => recordRights(area));
  return [can.change(), can.remove()];
};

describe('recordRights', () => {
  it.each<[string, PermissionSet, [boolean, boolean]]>([
    ['only sees', { ...STAFF_SETS['Sem nada'], VEHICLES: 'VIEW' }, [false, false]],
    ['changes', { ...STAFF_SETS['Sem nada'], VEHICLES: 'MANAGE' }, [true, false]],
    [
      'changes and deletes',
      { ...STAFF_SETS['Sem nada'], VEHICLES: 'MANAGE', RECORD_DELETE: 'ON' },
      [true, true],
    ],
    [
      'the key of deleting opens nothing in an area the person only sees',
      { ...STAFF_SETS['Sem nada'], VEHICLES: 'VIEW', RECORD_DELETE: 'ON' },
      [false, false],
    ],
  ])('%s', (_who, set, expected) => {
    signInStaff(set);
    expect(rights('VEHICLES')).toEqual(expected);
  });

  it('owner and manager do everything', () => {
    signInOwner();
    expect(rights('EXPENSES')).toEqual([true, true]);
    sessionStorage.setItem('token', jwt({ sub: 'u', role: 'MANAGER', companyId: 'c1' }));
    expect(rights('EXPENSES')).toEqual([true, true]);
  });
});

/** PEND-0146: until the owner answers, the amount of the row goes with its area. */
describe('rowAmounts', () => {
  const shows = (area: 'CHARGES' | 'EXPENSES') =>
    TestBed.runInInjectionContext(() => rowAmounts(area))();

  it('the team without the area does not see the amount; with it, sees', () => {
    signInStaff(STAFF_SETS.Oficina);
    expect([shows('CHARGES'), shows('EXPENSES')]).toEqual([false, false]);
    signInStaff({ ...STAFF_SETS.Oficina, EXPENSES: 'VIEW' });
    expect([shows('CHARGES'), shows('EXPENSES')]).toEqual([false, true]);
  });

  it('the owner and the driver keep it', () => {
    signInOwner();
    expect(shows('CHARGES')).toBe(true);
    sessionStorage.setItem('token', jwt({ sub: 'u', role: 'DRIVER', companyId: 'c1' }));
    expect(shows('CHARGES')).toBe(true);
  });
});
