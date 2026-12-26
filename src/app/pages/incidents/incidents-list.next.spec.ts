import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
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
import { NotificationService } from '../../services/notification.service';
import { VehicleIncidentsService } from '../../services/vehicle-incidents.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { VehicleIncidentFilters } from '../../types/vehicle-incident.types';
import { IncidentsList } from './incidents-list';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const CAR = '11111111-2222-4333-8444-555555555555';
const SOLD = '77777777-2222-4333-8444-555555555555';
const row = (over: object) => ({
  id: 'i1', vehicleId: CAR, rentalId: null, driverId: null, incidentType: 'COLLISION', incidentTypeLabel: 'Colisão',
  occurredAt: '2026-12-07T14:30:00', location: 'Rua Exemplo, 200', estimatedCostCents: 380000, actualCostCents: null,
  resolutionStatus: 'IN_REPAIR', resolutionStatusLabel: 'Em reparo', insuranceStatus: 'FILED',
  insuranceStatusLabel: 'Aberto na seguradora', insuranceClaimNumber: null, createdDate: '2026-12-07T15:00:00', ...over,
});
const ROWS = [
  row({}),
  row({
    id: 'i2', incidentType: 'DAMAGE', incidentTypeLabel: 'Dano ao veículo', estimatedCostCents: 90000, actualCostCents: 118000,
    resolutionStatus: 'RESOLVED', resolutionStatusLabel: 'Resolvido', insuranceStatus: 'NOT_FILED',
    insuranceStatusLabel: 'Não acionado', paidBy: 'DRIVER', location: null,
  }),
];
const SUMMARY = {
  openCount: 0, inRepairCount: 1, activeCount: 1, writtenOffCount: 0, totalEstimatedCostCents: 470000,
  totalActualCostCents: 118000, insuranceFiledCount: 1, awaitingInsurerCount: 1, openEstimatedCostCents: 380000,
};
const COUNTS: Record<string, number> = { '': 2, ACTIVE: 1, OPEN: 0, IN_REPAIR: 1, RESOLVED: 1, WRITTEN_OFF: 0 };

function incidents(rows: unknown[] = ROWS, summary: object = SUMMARY) {
  return {
    items: signal(rows), loading: signal(false), error: signal<string | null>(null),
    page: signal(0), size: signal(20), total: signal(rows.length),
    list: vi.fn((_f?: VehicleIncidentFilters) => of({ content: rows, page: 0, size: 20, total: rows.length })),
    query: vi.fn((f: VehicleIncidentFilters) => of({ content: [], page: 0, size: 1, total: COUNTS[f.resolutionStatus ?? ''] })),
    summary: vi.fn(() => of(summary)),
    getOne: vi.fn(),
    remove: vi.fn((_id: string) => new Subject<void>()),
  };
}

async function open(url = '/lista', service = incidents(), newLook = true) {
  const notify = { push: vi.fn(), success: vi.fn(), error: vi.fn() };
  const opened = await openListPage(IncidentsList, url, [
    { provide: VehicleIncidentsService, useValue: service },
    {
      provide: VehiclesService,
      useValue: {
        list: () => of({ content: [{ id: CAR, plate: 'TST1A11', brand: 'Fiat', model: 'Argo', type: 'CAR' }] }),
        getOne: (id: string) => of({ id, plate: 'TST9Z99', brand: 'VW', model: 'Gol' }),
      },
    },
    { provide: NotificationService, useValue: notify },
  ], newLook);
  return { ...opened, service, notify };
}

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('Sinistros, new look', () => {
  it('follows the recipe, with the numbers of the server', async () => {
    const { el, kpi, tab } = await open();
    expectListRecipe(el, '/sinistros/novo');
    expect(kpi('inRepair').textContent).toMatch(/Em reparo.*1.*Nenhum em aberto/s);
    expect(kpi('resolved').textContent).toMatch(/1.*Sem perda total/s);
    expect(kpi('estimated').textContent).toMatch(/3\.800.*Em aberto e em reparo/s);
    expect(kpi('actual').textContent).toMatch(/1\.180.*1 com seguro acionado/s);
    expect(tab('Não encerrados').textContent).toContain('1');
    expect([...el.querySelectorAll('[data-incident-note]')].map((n) => n.textContent)).toEqual([
      '07/12 às 14:30, Rua Exemplo, 200. Custo estimado',
      '07/12 às 14:30. Custo real, pago pelo motorista',
    ]);
    const cards = [...el.querySelectorAll('[data-card]')].map((c) => c.textContent);
    expect(cards[0]).toMatch(/3\.800,00.*Colisão, seguro acionado/s);
    expect(cards[1]).toMatch(/1\.180,00.*Dano ao veículo, seguro não acionado/s);
  });

  it('the third party is never asked for: the list opens no record', async () => {
    const { service } = await open();
    expect(service.getOne).not.toHaveBeenCalled();
  });

  it('money the server hides, or a summary that fails, is a dash and never zero', async () => {
    const hidden = { ...SUMMARY, openEstimatedCostCents: undefined, totalActualCostCents: null };
    const { kpi } = await open('/lista', incidents(ROWS, hidden));
    expect(kpi('estimated').textContent).toContain('—');
    expect(kpi('actual').textContent).toContain('—');
    TestBed.resetTestingModule();
    const service = incidents();
    service.summary.mockReturnValue(throwError(() => new Error('500')) as never);
    const failed = await open('/lista', service);
    expect(failed.kpi('estimated').textContent).toContain('—');
    expect(failed.kpi('inRepair').textContent).toContain('1');
  });

  it('every filter of today comes from the address and goes back to it, the car included', async () => {
    const { service, tab, settle, router } = await open(
      `/lista?vehicleId=${CAR}&status=ACTIVE&tipo=THEFT&seguro=DENIED&de=2026-01-01&ate=2026-02-01&ordem=actual_cost_desc&pagina=2`,
    );
    expect(service.list).toHaveBeenLastCalledWith(
      expect.objectContaining({
        vehicleId: CAR, resolutionStatus: 'ACTIVE', incidentType: 'THEFT', insuranceStatus: 'DENIED',
        from: '2026-01-01', to: '2026-02-01', sort: 'actual_cost_desc', page: 1,
      }),
    );
    tab('Perda total').click();
    await settle();
    expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining({ resolutionStatus: 'WRITTEN_OFF', vehicleId: CAR, page: 0 }));
    expect(router.url).toContain(`vehicleId=${CAR}`);
    expect(router.url).toContain('status=WRITTEN_OFF');
  });

  it('a car out of the select is a chip that can be removed', async () => {
    const { el, service, settle, router } = await open(`/lista?vehicleId=${SOLD}`);
    expect(el.querySelector('[data-vehicle-filter-chip]')!.textContent).toContain('TST-9Z99, VW Gol');
    el.querySelector<HTMLElement>('[data-vehicle-filter-clear]')!.click();
    await settle();
    expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining({ vehicleId: undefined }));
    expect(router.url).not.toContain('vehicleId');
  });

  it('every action of today is in the row menu', async () => {
    expect((await open()).menuOf(0)).toEqual(['Editar', 'Excluir']);
  });

  it('one delete for two taps, and a lost answer never says it was not deleted', async () => {
    const { pick, service, settle, el, notify } = await open();
    await pick(0, 'Excluir');
    const confirm = () => dialogButtons().find((b) => b.textContent!.trim() === 'Excluir')!;
    expect(document.querySelector('[role="alertdialog"]')!.textContent).toContain('Os anexos também serão apagados.');
    confirm().click();
    confirm().click();
    await settle();
    expect(service.remove).toHaveBeenCalledTimes(1);
    (service.remove.mock.results[0].value as Subject<void>).error(new HttpErrorResponse({ status: 0 }));
    await settle();
    expect(el.textContent).toContain('O sinistro pode ter sido excluído.');
    expect(notify.error).not.toHaveBeenCalled();
  });

  const removing = async () => {
    const opened = await open();
    await opened.pick(0, 'Excluir');
    await confirmDialog(opened, 'Excluir');
    return { opened, notify: opened.notify, answer: opened.service.remove.mock.results[0].value as Subject<unknown> };
  };

  it('an answer that comes after leaving is told with the day of the incident, or does nothing', () =>
    expectAnswerAfterLeaving(removing, /^Sinistro de 07\/12: .*pode ter sido excluído/));

  it('after a delete the list and its numbers are read again', async () => {
    const { opened, answer } = await removing();
    const { service } = opened;
    service.list.mockClear();
    service.summary.mockClear();
    service.query.mockClear();
    answer.next(undefined);
    answer.complete();
    expect(service.list).toHaveBeenCalledTimes(1);
    expect(service.summary).toHaveBeenCalledTimes(1);
    expect(service.query).toHaveBeenCalled();
  });

  it.each(['tipo=THEFT', 'seguro=DENIED', 'de=2026-01-01'])('%s: the tabs show no count', async (filter) => {
    const { el, service } = await open(`/lista?${filter}`);
    expectTabsWithoutCounts(el);
    expectOwnedErrors(service.query);
  });

  it("today's look never asks for the numbers of the new one, not even after a delete", async () => {
    const { harness, service } = await open('/lista', incidents(), false);
    const page = harness.routeDebugElement!.componentInstance as unknown as { askDelete(i: unknown): void; confirmDelete(): void };
    page.askDelete(ROWS[0]);
    page.confirmDelete();
    const answer = service.remove.mock.results[0].value as Subject<void>;
    answer.next();
    answer.complete();
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(service.query).not.toHaveBeenCalled();
    expect(service.summary).not.toHaveBeenCalled();
  });

  it('one car in the address: the cards and the tabs count that car, never the company', async () => {
    const { el, kpi, tab, service, settle } = await open(`/lista?vehicleId=${SOLD}`);
    expect(service.summary).not.toHaveBeenCalled();
    expect(service.query.mock.calls.every(([f]) => f.vehicleId === SOLD)).toBe(true);
    expect([...el.querySelectorAll('[data-kpi]')].map((c) => c.getAttribute('data-kpi'))).toEqual([
      'inRepair', 'resolved', 'open', 'writtenOff',
    ]);
    expect(kpi('inRepair').textContent).toMatch(/1.*De 2 deste carro/s);
    expect(tab('Resolvidos').textContent).toContain('1');

    // Back to every car: the numbers of the company, asked again.
    service.query.mockClear();
    el.querySelector<HTMLElement>('[data-vehicle-filter-clear]')!.click();
    await settle();
    expect(service.summary).toHaveBeenCalledTimes(1);
    expect(service.query.mock.calls.every(([f]) => f.vehicleId === undefined)).toBe(true);
    expect(kpi('estimated').textContent).toContain('3.800');
  });

  it('empty, no match and error are three different things', async () => {
    const service = incidents([]);
    const { el, tab, settle } = await open('/lista', service);
    const list = () => el.querySelector('app-data-list')!.textContent;
    expect(list()).toMatch(/Nenhum sinistro registrado.*Registrar sinistro/s);
    tab('Resolvidos').click();
    await settle();
    expect(list()).toContain('Limpar filtros');
    service.error.set('Não foi possível carregar os sinistros.');
    await settle();
    expect(list()).toContain('Tentar');
  });

  it('a list that failed says no total, and trying again reads its numbers too', async () => {
    const opened = await open('/lista?status=RESOLVED');
    await expectFailedList(opened, opened.service.error, opened.service.query);
  });
});
