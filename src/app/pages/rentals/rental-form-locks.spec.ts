import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RentalService } from './rental.service';
import { PermissionSet, STAFF_SETS, signInOwner, signInStaff } from '../../services/staff-access.testing';
import type { RentalBillingFrequency, RentalResponseDto } from '../../types/rental.types';
import { DEPOSIT_KEPT, rentalFormLocks } from './rental-form-locks';

const RENTAL = {
  id: 'r1',
  vehicleId: 'v1',
  driverId: 'd1',
  startDate: '2026-12-01',
  endDate: '2027-01-31',
  firstPaymentDate: '2026-12-08',
  billingFrequency: 'WEEKLY',
  periodRate: 60_000,
  caucaoAmount: 50_000,
  caucaoPaid: true,
  lateFineType: 'FIXED',
  lateFineValue: 2_000,
  lateInterestPercentPerMonth: 1,
  extraKmPrice: 150,
  automaticCharge: true,
} as unknown as RentalResponseDto;

const text = (value = '') => new FormControl(value, { nonNullable: true });

describe('rentalFormLocks', () => {
  let list: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    list = vi.fn(() => of({ content: [RENTAL], total: 1 }));
    TestBed.configureTestingModule({
      providers: [{ provide: RentalService, useValue: { list, getById: () => of(RENTAL) } }],
    });
  });

  function open(set: PermissionSet | null, editing: boolean) {
    if (set) signInStaff(set);
    else signInOwner();
    const controls = {
      vehicleId: text(),
      driverId: text(),
      startDate: text(),
      endDate: text(),
      firstPaymentDate: text(),
      billingFrequency: new FormControl<RentalBillingFrequency>('WEEKLY', { nonNullable: true }),
      periodRateReais: text(),
      caucaoReais: text(),
      caucaoPaid: new FormControl(false, { nonNullable: true }),
      lateFineType: text(),
      lateFineValueInput: text(),
      lateInterestPercent: text(),
      extraKmPriceReais: text(),
      automaticCharge: new FormControl(false, { nonNullable: true }),
    };
    const fill = vi.fn();
    const locks = TestBed.runInInjectionContext(() =>
      rentalFormLocks(
        controls,
        () => editing,
        { driver: () => 'Pessoa Exemplo', vehicle: () => 'TST-1A11' },
        fill,
      ),
    );
    if (editing) locks.hold(RENTAL);
    return { controls, fill, locks };
  }

  it('an edit without charges to change: the money is text with the reason, and goes back as it came', () => {
    const { locks, controls } = open(STAFF_SETS.Administrativo, true);
    const rate = locks.money()!.rate;
    expect(rate.why).toMatch(/cobran/i);
    expect(rate.rows.map((row) => row.value).join(' ')).toMatch(/600,00/);
    expect(locks.contract()!.rows.map((row) => row.value)).toEqual([
      'TST-1A11',
      'Pessoa Exemplo',
      '01/12/2026',
      '31/01/2027',
    ]);
    expect(controls.periodRateReais.disabled).toBe(true);
    expect(controls.vehicleId.disabled).toBe(true);
    expect(locks.keptOnEdit()).toEqual({
      caucaoPaid: true,
      lateFineType: 'FIXED',
      lateFineValue: 2_000,
      extraKmPrice: null,
    });
    expect(list).not.toHaveBeenCalled();
  });

  it('a new one without charges to change: repeats the last rental of the car', () => {
    const { locks, controls, fill } = open(STAFF_SETS.Administrativo, false);
    expect(locks.problem()).toMatch(/Escolha o veículo/);
    controls.vehicleId.setValue('v1');
    TestBed.tick();
    expect(list).toHaveBeenCalledWith({ vehicleId: 'v1', size: 100 }, expect.anything());
    expect(fill).toHaveBeenLastCalledWith(expect.objectContaining({ periodRateReais: '600,00' }));
    expect(locks.problem()).toBeNull();
    expect(locks.keptOnCreate()).toEqual({ extraKmPrice: 150 });
  });

  it.each([true, false])('the owner (editing: %s): the form of always, and nothing is read', (editing) => {
    const { locks, controls } = open(null, editing);
    controls.vehicleId.setValue('v1');
    TestBed.tick();
    expect(locks.money()).toBeNull();
    expect(locks.contract()).toBeNull();
    expect(locks.dates()).toBeNull();
    expect(locks.firstPayment()).toBeNull();
    expect(locks.depositHint()).toBeNull();
    expect(locks.keptOnEdit()).toEqual({});
    expect(controls.periodRateReais.enabled).toBe(true);
    expect(list).not.toHaveBeenCalled();
  });

  it('who changes charges without the key of canceling is told about the deposit', () => {
    const changes = { ...STAFF_SETS.Administrativo, CHARGES: 'MANAGE' };
    const { locks } = open(changes, true);
    expect(locks.money()).toBeNull();
    expect(locks.depositHint()).toBe('Só quem pode cancelar cobranças tira a caução.');
  });

  it('without that key the form refuses a deposit of zero or empty, and accepts another amount', () => {
    const changes = { ...STAFF_SETS.Administrativo, CHARGES: 'MANAGE' };
    const refused = (set: PermissionSet | null, editing = true) => {
      const { caucaoReais } = open(set, editing).controls;
      return ['', '0', '0,00', '400,00'].map((value) => {
        caucaoReais.setValue(value);
        return caucaoReais.hasError('depositKept');
      });
    };
    expect(refused(changes)).toEqual([true, true, true, false]);
    expect(DEPOSIT_KEPT).toBe('Só quem pode cancelar cobranças tira a caução.');
    const none = [false, false, false, false];
    expect(refused({ ...changes, CHARGE_DISCOUNT_CANCEL: 'ON' })).toEqual(none);
    expect(refused(null)).toEqual(none);
    expect(refused(changes, false)).toEqual(none);
  });
});
