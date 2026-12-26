import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FinesService } from '../../services/fines.service';
import { PermissionSet, STAFF_SETS, signInOwner, signInStaff } from '../../services/staff-access.testing';
import { provideUiNextOn } from '../../services/ui-next.testing';
import { VehiclesService } from '../../services/vehicles.service';
import type { FineFilters } from '../../types/fine.types';
import type { FineListFilters } from './fine-list-filters';
import { FineListNumbers } from './fine-list-numbers';

/** The numbers of ONE car: its summary brings revenue and cost, so it is not for everybody. */
describe('FineListNumbers, one car', () => {
  const summary = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    summary.mockReset().mockReturnValue(of({ fines: { openCount: 2, openAmountCents: 26_032 } }));
    const total = (f: FineFilters) => (f.status === 'PENDING' ? 2 : 0);
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        { provide: VehiclesService, useValue: { getGerenciaSummary: summary } },
        {
          provide: FinesService,
          useValue: { query: (f: FineFilters) => of({ content: [], total: total(f) }) },
        },
      ],
    });
  });

  function open(set: PermissionSet | null) {
    if (set) signInStaff(set);
    else signInOwner();
    const filters = { vehicle: () => 'v1', activeTile: () => null, narrowed: () => false };
    const numbers = TestBed.runInInjectionContext(
      () => new FineListNumbers(filters as unknown as FineListFilters),
    );
    numbers.load();
    TestBed.tick();
    return numbers.cards().map(({ key, value, format, detail }) => ({ key, value, format, detail }));
  }

  it.each<[string, PermissionSet]>([
    ['no money area', STAFF_SETS.Oficina],
    ['only the charges', { ...STAFF_SETS.Oficina, CHARGES: 'VIEW' }],
    ['only the expenses', { ...STAFF_SETS.Oficina, EXPENSES: 'VIEW' }],
  ])('%s: the summary is not asked for, and the four cards count', (_who, set) => {
    const cards = open(set);
    expect(summary).not.toHaveBeenCalled();
    expect(cards.map((card) => card.key)).toEqual(['open', 'driver', 'decide', 'dueSoon']);
    // Two fines to pay, counted: not R$ 0,00 and not a dash.
    expect(cards[0]).toEqual({ key: 'open', value: 2, format: undefined, detail: 'Falta pagar' });
  });

  it.each<[string, PermissionSet | null]>([
    ['the owner', null],
    ['who sees the result of the car', STAFF_SETS.Financeiro],
  ])('%s: the amount comes from the summary, as before', (_who, set) => {
    const cards = open(set);
    expect(summary).toHaveBeenCalledWith('v1');
    expect(cards[0]).toMatchObject({ value: 26_032, format: 'brl-cents', detail: '2 multas' });
  });
});
