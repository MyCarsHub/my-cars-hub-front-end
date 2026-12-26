import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  confirmDialog,
  dialogButtons,
  expectAnswerAfterLeaving,
  expectFailedList,
  expectListRecipe,
  expectOwnedErrors,
  expectTabsWithoutCounts,
  openListPage,
} from '../../components/lists/list-page.testing';
import { FleetFinanceService } from '../../services/fleet-finance.service';
import { InsurancesService } from '../../services/insurances.service';
import { NotificationService } from '../../services/notification.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { InsuranceFilters, InsuranceListItem } from '../../types/insurance.types';
import { InsurancesList } from './insurances-list';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const CAR = '11111111-2222-4333-8444-555555555555';
const OTHER = '77777777-2222-4333-8444-555555555555';
const row = (over: Partial<InsuranceListItem>): InsuranceListItem => ({
  id: 's1', createdDate: '2026-01-02T10:00:00Z', vehicleId: CAR, vehiclePlate: 'TST0A10', vehicleBrand: 'Chevrolet',
  vehicleModel: 'Onix', insurer: 'Seguradora Exemplo', policyNumber: 'EX-0001', coverageType: 'COMPREHENSIVE',
  premiumAmount: 240000, deductibleAmount: 200000, startDate: '2026-01-12', endDate: '2027-01-12', paymentMethod: null,
  status: 'ACTIVE', cancelledDate: null, daysToExpiry: 22, ...over,
});
const ROWS = [
  row({}),
  row({ id: 's2', vehiclePlate: 'TST1B11', daysToExpiry: 5, deductibleAmount: null }),
  row({ id: 's3', vehiclePlate: 'TST2C12', status: 'SUSPENDED', daysToExpiry: 3 }),
  row({ id: 's4', vehiclePlate: 'TST4E14', status: 'EXPIRED', daysToExpiry: -10 }),
];
const SUMMARY = { activeCount: 2, expiringSoonCount: 2, expiredCount: 1, cancelledCount: 0, premiumTotalActive: 480000 };

/** The list of one car, as its page in Gerência opens it; the car changes without a new page. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InsurancesList],
  template: `<app-insurances-list [vehicleIdPrefilter]="car()" />`,
})
class OneCar {
  readonly car = signal(CAR);
}

function api(rows: InsuranceListItem[] = ROWS) {
  return {
    insurances: signal(rows), loading: signal(false), error: signal<string | null>(null),
    page: signal(0), size: signal(20), total: signal(rows.length),
    list: vi.fn((_f: InsuranceFilters) => of({ content: rows, page: 0, size: 20, total: rows.length })),
    query: vi.fn((f: InsuranceFilters, _c?: unknown) => {
      const found = rows.filter((r) =>
        f.expiringInDays ? r.status === 'ACTIVE' && r.daysToExpiry! <= f.expiringInDays : !f.status || r.status === f.status,
      );
      return of({ content: found.slice(0, 1), page: 0, size: 1, total: found.length });
    }),
    cancel: vi.fn((..._a: unknown[]) => new Subject<unknown>()),
    remove: vi.fn((..._a: unknown[]) => new Subject<unknown>()),
  };
}

async function open(url = '/lista', service = api(), over: { newLook?: boolean; page?: typeof OneCar } = {}) {
  const notify = { success: vi.fn(), error: vi.fn() };
  const fleet = {
    insurancesSummary: vi.fn((..._a: unknown[]) => of(SUMMARY)),
    pickVehicles: vi.fn(() => of({ content: [], page: 0, size: 50, total: 0 })),
  };
  const car = { plate: 'TST0A10', brand: 'Chevrolet', model: 'Onix' };
  const opened = await openListPage(
    over.page ?? InsurancesList,
    url,
    [
      { provide: InsurancesService, useValue: service },
      {
        provide: VehiclesService,
        useValue: {
          list: () => of({ content: [{ id: CAR, ...car }], page: 0, size: 100, total: 1 }),
          getOne: (id: string) => of({ id, ...car }),
        },
      },
      { provide: FleetFinanceService, useValue: fleet },
      { provide: NotificationService, useValue: notify },
    ],
    over.newLook ?? true,
  );
  return { ...opened, service, fleet, notify };
}
const flat = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('Seguros, new look', () => {
  it('follows the recipe, with the numbers of the server and what ends first on top', async () => {
    const { el, kpi, tab, service, fleet } = await open();
    expectListRecipe(el, null);
    expect(service.list).toHaveBeenCalledWith(expect.objectContaining({ sort: 'end_date_asc' }));
    expect(flat(kpi('active'))).toMatch(/2.*Nenhuma cancelada/);
    expect(flat(kpi('premium'))).toMatch(/4\.800.*Das 2 ativas/);
    expect(flat(kpi('expiring'))).toMatch(/2.*Nos próximos 30 dias/);
    expect(flat(kpi('expired'))).toMatch(/1.*Sem cobertura/);
    expect(flat(tab('Todas'))).toContain('4');
    expect(flat(tab('Suspensas'))).toContain('1');
    expect(flat(tab('Canceladas'))).toContain('0');
    expectOwnedErrors(service.query);
    expectOwnedErrors(fleet.insurancesSummary);
  });

  it('the row says the policy in full, and only an active one counts the days', async () => {
    const { el } = await open();
    const notes = [...el.querySelectorAll('[data-insurance-note]')].map(flat);
    expect(notes[0]).toMatch(/^Apólice EX-0001\. Compreensiva, 12\/01\/26 a 12\/01\/27\. Franquia R\$ 2\.000,00$/);
    expect(notes[1]).not.toContain('Franquia');
    expect([...el.querySelectorAll('[data-card] app-status-chip')].map(flat)).toEqual([
      'Vence em 22 dias', 'Vence em 5 dias', 'Suspensa', 'Expirada',
    ]);
  });

  it('a window of expiry and a situation are never asked together', async () => {
    const { el, service, tab, settle, router } = await open('/lista?vence=15&pagina=2');
    expect(service.list).toHaveBeenCalledWith(
      expect.objectContaining({ expiringInDays: 15, status: undefined, page: 1 }),
    );
    expectTabsWithoutCounts(el);
    tab('Canceladas').click();
    await settle();
    expect(service.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ expiringInDays: null, status: 'CANCELLED', page: 0 }),
    );
    expect(router.url).toContain('status=CANCELLED');
    expect(router.url).not.toContain('vence');
  });

  it('one car in the address: its own numbers, and the ones of the company when it is removed', async () => {
    const { el, kpi, service, fleet, settle } = await open(`/lista?vehicleId=${CAR}`, api([ROWS[0], ROWS[3]]));
    expect(fleet.insurancesSummary).not.toHaveBeenCalled();
    expect(service.query.mock.calls.every(([f]) => f.vehicleId === CAR)).toBe(true);
    expect(flat(kpi('premium'))).toMatch(/2\.400.*Da apólice ativa/);
    el.querySelector<HTMLElement>('[data-vehicle-filter-clear]')!.click();
    await settle();
    expect(fleet.insurancesSummary).toHaveBeenCalledTimes(1);
    expect(flat(kpi('premium'))).toContain('4.800');
  });

  it('the page of one car: no "Adicionar", and another car opens another list', async () => {
    const { el, service, fleet, harness, settle } = await open('/lista', api(), { page: OneCar });
    expect(el.textContent).toContain('TST-0A10, Chevrolet Onix');
    expect(el.querySelector('app-list-create')).toBeNull();
    (harness.routeDebugElement!.componentInstance as OneCar).car.set(OTHER);
    await settle();
    expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining({ vehicleId: OTHER, page: 0 }));
    expect(fleet.insurancesSummary).not.toHaveBeenCalled();
  });

  it('every action of today is in the row menu; an expired one is not edited nor canceled', async () => {
    expect((await open()).menuOf(0)).toEqual(['Ver detalhes', 'Editar', 'Cancelar apólice', 'Excluir']);
    TestBed.resetTestingModule();
    expect((await open()).menuOf(3)).toEqual(['Ver detalhes', 'Excluir']);
  });

  it('"Novo" asks for a car without an active policy', async () => {
    const { el, settle, fleet } = await open();
    el.querySelector<HTMLElement>('app-list-create button')!.click();
    await settle();
    expect(document.querySelector('[data-testid="vehicle-picker"]')).not.toBeNull();
    expect(fleet.pickVehicles).toHaveBeenCalledWith({ kind: 'withoutActiveInsurance' }, expect.anything());
  });

  it.each([
    ['Cancelar apólice', 'cancel', 'A apólice pode ter sido cancelada.'],
    ['Excluir', 'remove', 'A apólice pode ter sido excluída.'],
  ] as const)('%s: two taps send one request, and a lost answer is not a "no"', async (words, call, maybe) => {
    const { pick, service, settle, el, notify } = await open();
    await pick(0, words);
    const button = dialogButtons().find((b) => b.textContent!.trim() === words)!;
    button.click();
    button.click();
    await settle();
    expect(service[call]).toHaveBeenCalledTimes(1);
    expect(service[call].mock.calls[0].slice(0, 2)).toEqual([CAR, 's1']);
    if (call === 'cancel') expect(service.cancel.mock.calls[0][2]).toEqual({ cancelledDate: '2026-12-23' });
    expectOwnedErrors(service[call]);
    service[call].mock.results[0].value.error(new HttpErrorResponse({ status: 0 }));
    await settle();
    expect(el.textContent).toContain(maybe);
    expect(notify.error).not.toHaveBeenCalled();
  });

  const removing = async () => {
    const opened = await open();
    await opened.pick(0, 'Excluir');
    await confirmDialog(opened, 'Excluir');
    return { opened, notify: opened.notify, answer: opened.service.remove.mock.results[0].value };
  };

  it('an answer that comes after leaving is told with the plate, or does nothing', () =>
    expectAnswerAfterLeaving(removing, /^Apólice de TST-0A10: .*pode ter sido excluída/));

  it('after a delete the list and its numbers are read again', async () => {
    const { opened, answer } = await removing();
    opened.service.list.mockClear();
    opened.fleet.insurancesSummary.mockClear();
    answer.next(undefined);
    answer.complete();
    expect(opened.notify.success).toHaveBeenCalledWith('Apólice excluída.');
    expect(opened.service.list).toHaveBeenCalledTimes(1);
    expect(opened.fleet.insurancesSummary).toHaveBeenCalledTimes(1);
  });

  it("today's look asks for nothing of the new one", async () => {
    const { el, service } = await open('/lista', api(), { newLook: false });
    expect(el.querySelector('app-fleet-insurances')).toBeNull();
    expect(service.query).not.toHaveBeenCalled();
    expect(service.list).toHaveBeenCalledTimes(1);
    expect(service.list).toHaveBeenCalledWith(expect.objectContaining({ sort: 'created_desc' }));
  });

  it('empty, no match and error are three different things', async () => {
    const service = api([]);
    const { el, tab, settle } = await open('/lista', service);
    const list = () => flat(el.querySelector('app-data-list'));
    expect(list()).toMatch(/Nenhum seguro cadastrado.*Adicionar seguro/);
    tab('Expiradas').click();
    await settle();
    expect(list()).toContain('Limpar filtros');
    service.error.set('Não foi possível carregar os seguros.');
    await settle();
    expect(list()).toContain('Tentar');
  });

  it('a list that failed says no total, and trying again reads its numbers too', async () => {
    const opened = await open('/lista?status=ACTIVE');
    await expectFailedList(opened, opened.service.error, opened.fleet.insurancesSummary);
  });
});
