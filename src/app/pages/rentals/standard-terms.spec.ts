import { FormControl } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { PermissionSet, STAFF_SETS, signInOwner, signInStaff } from '../../services/staff-access.testing';
import type { RentalBillingFrequency, RentalResponseDto } from '../../types/rental.types';
import { rentalMoneyRows } from './rental-money-rows';
import { rentalRights } from './rental-rights';
import { RentalService } from './rental.service';
import { standardTerms } from './standard-terms';

const rental = (over: Partial<RentalResponseDto> = {}) =>
  ({
    id: 'r1',
    billingFrequency: 'WEEKLY',
    periodRate: 70_000,
    caucaoAmount: 100_000,
    caucaoPaid: true,
    lateFineType: 'PERCENT',
    lateFineValue: 200,
    lateInterestPercentPerMonth: 1,
    dailyInterestAmount: null,
    extraKmPrice: null,
    automaticCharge: true,
    ...over,
  }) as unknown as RentalResponseDto;

/** Takes care of the vehicles and rentals and only reads the charges. */
const OFFICE = STAFF_SETS.Administrativo;
const plain = (text: string | undefined) => text?.replace(/\s/g, ' ');

describe('standardTerms: a new rental by who does not change charges', () => {
  const list = vi.fn();
  const getById = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    list.mockReset().mockReturnValue(of({ content: [{ id: 'r1', billingFrequency: 'WEEKLY' }] }));
    getById.mockReset().mockReturnValue(of(rental()));
    TestBed.configureTestingModule({
      providers: [
        { provide: RentalService, useValue: { list, getById } },
        { provide: ApiErrorService, useValue: { claim: vi.fn() } },
      ],
    });
  });

  function open(set: PermissionSet | null, active = true) {
    if (set) signInStaff(set);
    else signInOwner();
    const choice = {
      vehicleId: new FormControl('', { nonNullable: true }),
      billingFrequency: new FormControl<RentalBillingFrequency>('WEEKLY', { nonNullable: true }),
    };
    const fill = vi.fn();
    const terms = TestBed.runInInjectionContext(() => standardTerms(choice, () => active, fill));
    return { ...choice, fill, terms };
  }

  it('asks for the vehicle first, and then repeats the last rental billed the same way', () => {
    const { vehicleId, fill, terms } = open(OFFICE);
    expect(terms.problem()).toBe('Escolha o veículo. Os valores são os do último aluguel dele.');
    vehicleId.setValue('v1');
    expect(getById).toHaveBeenCalledWith('r1');
    expect(terms.problem()).toBeNull();
    expect(plain(terms.locks()?.rate.rows[0].value)).toBe('R$ 700,00');
    expect(fill).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'r1' }));
  });

  it('no rental billed that way: says why and empties the money', () => {
    const { vehicleId, billingFrequency, fill, terms } = open(OFFICE);
    vehicleId.setValue('v1');
    billingFrequency.setValue('MONTHLY');
    expect(terms.problem()).toContain('Quem pode mexer em cobranças cria este aluguel.');
    expect(terms.rental()).toBeNull();
    expect(fill).toHaveBeenLastCalledWith(null);
  });

  it('interest in reais per day is not repeated', () => {
    getById.mockReturnValue(of(rental({ dailyInterestAmount: 500 })));
    const { vehicleId, terms } = open(OFFICE);
    vehicleId.setValue('v1');
    expect(terms.problem()).toContain('juros em reais por dia');
    expect(terms.rental()).toBeNull();
  });

  it('a failed reading is told, and trying again reads again', () => {
    list.mockReturnValueOnce(throwError(() => new Error('500')));
    const { vehicleId, terms } = open(OFFICE);
    vehicleId.setValue('v1');
    expect(terms.failed()).toBe(true);
    terms.retry();
    expect(terms.failed()).toBe(false);
    expect(terms.rental()?.id).toBe('r1');
  });

  it.each<[string, PermissionSet | null, boolean]>([
    ['the owner', null, true],
    ['who changes charges', { ...OFFICE, CHARGES: 'MANAGE' }, true],
    ['an edit', OFFICE, false],
  ])('%s: reads nothing and locks nothing', (_who, set, active) => {
    const { vehicleId, fill, terms } = open(set, active);
    vehicleId.setValue('v1');
    expect(list).not.toHaveBeenCalled();
    expect(fill).not.toHaveBeenCalled();
    expect([terms.locks(), terms.problem(), terms.rental()]).toEqual([null, null, null]);
  });
});

describe('rentalMoneyRows', () => {
  const said = (r: RentalResponseDto) =>
    Object.values(rentalMoneyRows(r)).flatMap((rows) =>
      rows.map((row: { label: string; value: string }) => plain(`${row.label}: ${row.value}`)),
    );

  it('the money of the rental, in words', () => {
    expect(said(rental({ extraKmPrice: 80 }))).toEqual([
      'Valor de cada semana: R$ 700,00',
      'Caução: R$ 1.000,00, recebida',
      'Multa por atraso: 2%',
      'Juros por atraso: 1% ao mês',
      'Cada km a mais: R$ 0,80',
      'Como cobrar: Cobrança automática',
    ]);
  });

  it('what the rental does not have is said, not left as zero', () => {
    const bare = { caucaoAmount: 0, lateFineValue: 0, lateInterestPercentPerMonth: null };
    expect(said(rental({ ...bare, automaticCharge: false })).slice(1)).toEqual([
      'Caução: Sem caução',
      'Multa por atraso: Sem multa',
      'Juros por atraso: Sem juros',
      'Como cobrar: Recebimento por fora',
    ]);
  });
});

describe('rentalRights', () => {
  beforeEach(() => sessionStorage.clear());
  const may = () => {
    const can = TestBed.runInInjectionContext(() => rentalRights());
    return (Object.keys(can) as (keyof typeof can)[]).filter((key) => can[key]());
  };

  it('each act by its own key', () => {
    signInStaff(STAFF_SETS.Financeiro);
    expect(may()).toEqual(['seesMoney', 'charge', 'forgive', 'retry', 'note']);
    signInStaff(OFFICE);
    expect(may()).toEqual(['change', 'seesMoney', 'note']);
    signInStaff({ ...OFFICE, RENTAL_CANCEL: 'ON', RECORD_DELETE: 'ON' });
    // Deleting a rental also cancels its open charges.
    expect(may()).toEqual(['change', 'cancel', 'seesMoney', 'note']);
    signInOwner();
    expect(may()).toHaveLength(8);
  });
});
