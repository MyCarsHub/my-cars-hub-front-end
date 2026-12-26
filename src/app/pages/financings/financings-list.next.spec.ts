import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  confirmDialog,
  dialogButtons,
  expectAnswerAfterLeaving,
  expectFailedList,
  expectListRecipe,
  expectOwnedErrors,
  openListPage,
} from '../../components/lists/list-page.testing';
import { FleetFinanceService } from '../../services/fleet-finance.service';
import { NotificationService } from '../../services/notification.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { FinancingFilters, FinancingListItem } from '../../types/vehicle.types';
import { FinancingsList } from './financings-list';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const CAR = '11111111-2222-4333-8444-555555555555';
const row = (over: Partial<FinancingListItem>): FinancingListItem => ({
  id: 'f1', createdDate: '2026-01-02T10:00:00Z', vehicleId: CAR, vehiclePlate: 'TST6G16', vehicleBrand: 'Chevrolet',
  vehicleModel: 'Onix', contractDate: '2026-01-01', purchasePrice: 8000000, totalFinanced: 6200000, installments: 48,
  installmentAmount: 189000, status: 'ACTIVE', paidOffDate: null, overdueInstallments: 0, ...over,
});
const ROWS = [
  row({ overdueInstallments: 2 }),
  row({ id: 'f2', vehiclePlate: 'TST4E14' }),
  row({ id: 'f3', vehiclePlate: 'TST1B11', status: 'PAID_OFF', paidOffDate: '2026-05-12' }),
];
const SUMMARY = {
  activeCount: 2, paidOffCount: 1, overdueInstallments: 2, totalFinancedActive: 12400000, monthlyInstallmentsActive: 378000,
};

/** The list of one car, as its page in Gerência opens it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FinancingsList],
  template: `<app-financings-list vehicleIdPrefilter="${CAR}" />`,
})
class OneCar {}

function api(rows: FinancingListItem[] = ROWS) {
  const answer = { content: rows, page: 0, size: 20, total: rows.length };
  return {
    financings: signal(rows), financingsLoading: signal(false), financingsError: signal<string | null>(null),
    financingsPage: signal(0), financingsSize: signal(20), financingsTotal: signal(rows.length),
    list: vi.fn(() => of({ content: [{ id: CAR, plate: 'TST6G16', brand: 'Chevrolet', model: 'Onix' }], page: 0, size: 100, total: 1 })),
    getOne: (id: string) => of({ id, plate: 'TST6G16', brand: 'Chevrolet', model: 'Onix' }),
    listFleetFinancings: vi.fn((_f: FinancingFilters) => of(answer)),
    queryFleetFinancings: vi.fn((f: FinancingFilters, _c?: unknown) => {
      const found = rows.filter((r) => !f.status || r.status === f.status);
      return of({ content: found.slice(0, 1), page: 0, size: 1, total: found.length });
    }),
    markPaidOff: vi.fn((..._a: unknown[]) => new Subject<unknown>()),
    deleteFinancing: vi.fn((..._a: unknown[]) => new Subject<unknown>()),
  };
}

async function open(url = '/lista', service = api(), over: { newLook?: boolean; page?: typeof OneCar } = {}) {
  const notify = { success: vi.fn(), error: vi.fn() };
  const fleet = {
    financingsSummary: vi.fn((_c?: unknown) => of(SUMMARY)),
    pickVehicles: vi.fn(() => of({ content: [], page: 0, size: 50, total: 0 })),
  };
  const opened = await openListPage(
    over.page ?? FinancingsList,
    url,
    [
      { provide: VehiclesService, useValue: service },
      { provide: FleetFinanceService, useValue: fleet },
      { provide: NotificationService, useValue: notify },
    ],
    over.newLook ?? true,
  );
  return { ...opened, service, fleet, notify };
}
const flat = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

afterEach(() => TestBed.resetTestingModule());

describe('Financiamentos, new look', () => {
  it('follows the recipe, with the numbers of the server', async () => {
    const { el, kpi, tab, service, fleet } = await open();
    expectListRecipe(el, null);
    expect(flat(kpi('active'))).toMatch(/Ativos.*2.*1 quitado$/);
    expect(flat(kpi('financed'))).toContain('124.000');
    expect(flat(kpi('monthly'))).toContain('3.780');
    expect(flat(kpi('overdue'))).toMatch(/2.*Nos contratos ativos/);
    expect(flat(tab('Todos'))).toContain('3');
    expect(flat(tab('Quitados'))).toContain('1');
    expect([...el.querySelectorAll('[data-financing-note]')].map(flat)).toEqual([
      '2 parcelas vencidas', 'Contrato de 01/01/2026', 'Quitado em 12/05/2026',
    ]);
    expect(flat(el.querySelector('[data-card]'))).toMatch(/TST-6G16.*1\.890,00.*48 parcelas.*Atrasado/);
    expectOwnedErrors(service.queryFleetFinancings);
    expectOwnedErrors(fleet.financingsSummary);
  });

  it('a summary that fails is a dash, never zero, and the rows stay', async () => {
    const service = api();
    const { el, kpi } = await open('/lista', service);
    expect(el.querySelectorAll('[data-card]')).toHaveLength(3);
    TestBed.resetTestingModule();
    const again = await open('/lista', service);
    again.fleet.financingsSummary.mockReturnValue(throwError(() => new Error('500')) as never);
    // The retry of the list asks for the numbers again too.
    service.financingsError.set('Não foi possível carregar os financiamentos.');
    await again.settle();
    [...again.el.querySelectorAll('button')].find((b) => b.textContent!.includes('Tentar'))!.click();
    await again.settle();
    expect(flat(again.kpi('financed'))).toContain('—');
    expect(flat(kpi('financed'))).toContain('124.000');
  });

  it('the filters come from the address and go back to it', async () => {
    const { service, tab, settle, router } = await open(
      `/lista?vehicleId=${CAR}&status=ACTIVE&ordem=contract_date_asc&pagina=2`,
    );
    expect(service.listFleetFinancings).toHaveBeenCalledWith(
      expect.objectContaining({ vehicleId: CAR, status: 'ACTIVE', sort: 'contract_date_asc', page: 1 }),
    );
    tab('Quitados').click();
    await settle();
    expect(service.listFleetFinancings).toHaveBeenLastCalledWith(
      expect.objectContaining({ vehicleId: CAR, status: 'PAID_OFF', page: 0 }),
    );
    expect(router.url).toContain('status=PAID_OFF');
    expect(router.url).toContain(`vehicleId=${CAR}`);
  });

  it('one car in the address: its own numbers, and the ones of the company when it is removed', async () => {
    const { el, kpi, service, fleet, settle } = await open(`/lista?vehicleId=${CAR}`, api([ROWS[0], ROWS[2]]));
    expect(fleet.financingsSummary).not.toHaveBeenCalled();
    expect(service.queryFleetFinancings.mock.calls.every(([f]) => f.vehicleId === CAR)).toBe(true);
    expect(flat(kpi('financed'))).toContain('62.000');
    expect(flat(kpi('overdue'))).toContain('2');
    el.querySelector<HTMLElement>('[data-vehicle-filter-clear]')!.click();
    await settle();
    expect(fleet.financingsSummary).toHaveBeenCalledTimes(1);
    expect(flat(kpi('financed'))).toContain('124.000');
  });

  it('two active contracts of one car: a dash, the screen never adds money', async () => {
    const { kpi } = await open(`/lista?vehicleId=${CAR}`);
    expect(flat(kpi('active'))).toContain('2');
    expect(flat(kpi('financed'))).toContain('—');
  });

  it('the page of one car: no car filter and no "Adicionar", like today', async () => {
    const { el, service, fleet } = await open('/lista', api(), { page: OneCar });
    expect(el.textContent).toContain('TST-6G16, Chevrolet Onix');
    expect(el.querySelector('app-list-create')).toBeNull();
    expect(service.listFleetFinancings).toHaveBeenCalledWith(expect.objectContaining({ vehicleId: CAR }));
    expect(fleet.financingsSummary).not.toHaveBeenCalled();
    expect(el.querySelectorAll('[data-kpi]')).toHaveLength(4);
  });

  it('every action of today is in the row menu; a paid-off one cannot be paid off again', async () => {
    const { menuOf } = await open();
    expect(menuOf(0)).toEqual(['Ver detalhes', 'Quitar', 'Excluir']);
    expect((await reopened()).menuOf(2)).toEqual(['Ver detalhes', 'Excluir']);
  });
  const reopened = () => {
    TestBed.resetTestingModule();
    return open();
  };

  it('"Novo" asks for a car without an active financing', async () => {
    const { el, settle, fleet } = await open();
    el.querySelector<HTMLElement>('app-list-create button')!.click();
    await settle();
    expect(document.querySelector('[data-testid="vehicle-picker"]')).not.toBeNull();
    expect(fleet.pickVehicles).toHaveBeenCalledWith({ kind: 'withoutActiveFinancing' }, expect.anything());
  });

  it.each([
    ['Quitar', 'markPaidOff', 'O financiamento pode ter sido quitado.'],
    ['Excluir', 'deleteFinancing', 'O financiamento pode ter sido excluído.'],
  ] as const)('%s: two taps send one request, and a lost answer is not a "no"', async (words, call, maybe) => {
    const { pick, service, settle, el, notify } = await open();
    await pick(0, words);
    const button = dialogButtons().find((b) => b.textContent!.trim() === words)!;
    button.click();
    button.click();
    await settle();
    expect(service[call]).toHaveBeenCalledTimes(1);
    expect(service[call].mock.calls[0].slice(0, 2)).toEqual([CAR, 'f1']);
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
    return { opened, notify: opened.notify, answer: opened.service.deleteFinancing.mock.results[0].value };
  };

  it('an answer that comes after leaving is told with the plate, or does nothing', () =>
    expectAnswerAfterLeaving(removing, /^Financiamento de TST-6G16: .*pode ter sido excluído/));

  it('after a delete the list and its numbers are read again', async () => {
    const { opened, answer } = await removing();
    opened.service.listFleetFinancings.mockClear();
    opened.fleet.financingsSummary.mockClear();
    answer.next(undefined);
    answer.complete();
    expect(opened.notify.success).toHaveBeenCalledWith('Financiamento excluído.');
    expect(opened.service.listFleetFinancings).toHaveBeenCalledTimes(1);
    expect(opened.fleet.financingsSummary).toHaveBeenCalledTimes(1);
  });

  it("today's look asks for nothing of the new one", async () => {
    const { el, service } = await open('/lista', api(), { newLook: false });
    expect(el.querySelector('app-fleet-financings')).toBeNull();
    expect(service.queryFleetFinancings).not.toHaveBeenCalled();
    expect(service.listFleetFinancings).toHaveBeenCalledTimes(1);
  });

  it('empty, no match and error are three different things', async () => {
    const service = api([]);
    const { el, tab, settle } = await open('/lista', service);
    const list = () => flat(el.querySelector('app-data-list'));
    expect(list()).toMatch(/Nenhum financiamento cadastrado.*Adicionar financiamento/);
    tab('Quitados').click();
    await settle();
    expect(list()).toContain('Limpar filtros');
    service.financingsError.set('Não foi possível carregar os financiamentos.');
    await settle();
    expect(list()).toContain('Tentar');
  });

  it('a list that failed says no total, and trying again reads its numbers too', async () => {
    const opened = await open('/lista?status=ACTIVE');
    await expectFailedList(opened, opened.service.financingsError, opened.fleet.financingsSummary);
  });
});
