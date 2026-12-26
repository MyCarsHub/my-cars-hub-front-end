import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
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
import { DashboardService } from '../../services/dashboard.service';
import { MaintenancesService } from '../../services/maintenances.service';
import { NotificationService } from '../../services/notification.service';
import { everyTestAsOwner } from '../../services/staff-access.testing';
import { VehiclesService } from '../../services/vehicles.service';
import { MAINTENANCE_SORT_OPTIONS, type MaintenanceFilters } from '../../types/maintenance.types';
import { MaintenancesList } from './maintenances-list';

const row = (over: object) => ({
  id: 'm1', vehicleId: 'v1', type: 'OIL', description: 'Troca de óleo', serviceDate: '2026-12-26', hodometerReading: null,
  costCents: 28000, nextServiceDate: null, status: 'SCHEDULED', createdDate: '2026-12-01T10:00:00Z', ...over,
});
const ROWS = [
  row({ id: 'm1', status: 'IN_PROGRESS', type: 'PREVENTIVE', serviceDate: '2026-12-20' }),
  row({ id: 'm2' }),
  row({ id: 'm3', status: 'DONE', type: 'CORRECTIVE', serviceDate: '2026-12-09', nextServiceDate: '2027-03-21', paidBy: 'DRIVER' }),
  row({ id: 'm4', status: 'CANCELED', serviceDate: '2025-02-01', nextServiceDate: '2026-12-01' }),
];
const COUNTS: Record<string, number> = { '': 6, IN_PROGRESS: 1, SCHEDULED: 2, DONE: 3, CANCELED: 0 };
const FIRST: Record<string, string> = { IN_PROGRESS: '2026-12-20', SCHEDULED: '2026-12-26', DONE: '2026-11-21' };
const CARS = [{ id: 'v1', plate: 'TST1A11', brand: 'Fiat', model: 'Argo', type: 'CAR' }];
/** What `GET /maintenances` understands; anything else silently becomes the default order. */
const SERVER_SORTS = [
  'service_date_desc', 'service_date_asc', 'next_service_date_asc', 'next_service_date_desc',
  'cost_desc', 'cost_asc', 'created_asc', 'created_desc',
];

function maintenances(rows: unknown[] = ROWS) {
  return {
    items: signal(rows), loading: signal(false), error: signal<string | null>(null),
    page: signal(0), size: signal(20), total: signal(rows.length),
    list: vi.fn((_f?: MaintenanceFilters) => of({ content: rows, page: 0, size: 20, total: rows.length })),
    query: vi.fn((f: MaintenanceFilters) =>
      of({ content: [row({ serviceDate: FIRST[f.status ?? ''] })], page: 0, size: 1, total: COUNTS[f.status ?? ''] }),
    ),
    remove: vi.fn((_id: string) => new Subject<void>()),
    cancel: vi.fn((_id: string) => new Subject<void>()),
    conclude: vi.fn((_id: string, _body: unknown) => new Subject<void>()),
  };
}

@Component({ imports: [MaintenancesList], template: '<app-maintenances-list vehicleIdPrefilter="v1" />' })
class OneCar {}

async function open(url = '/lista', service = maintenances(), page: typeof MaintenancesList | typeof OneCar = MaintenancesList, newLook = true) {
  const notify = { push: vi.fn(), success: vi.fn(), error: vi.fn() };
  const dashboard = { loadOverview: vi.fn(() => of({ finance: { maintenanceExpenseCents: 124000 } })) };
  const opened = await openListPage(page, url, [
    { provide: MaintenancesService, useValue: service },
    { provide: DashboardService, useValue: dashboard },
    {
      provide: VehiclesService,
      useValue: {
        list: () => of({ content: CARS }),
        getOne: () => of({ id: 'v1', hodometer: 51000 }),
        getGerenciaSummary: () =>
          of({ maintenances: { openCount: 3, nextServiceDate: '2027-02-19' }, finance: { totalMaintenanceExpenseCents: 28000 } }),
      },
    },
    { provide: NotificationService, useValue: notify },
  ], newLook);
  return { ...opened, service, notify, dashboard };
}
const dialogButton = (words: string) => dialogButtons().find((b) => b.textContent!.trim() === words)!;

everyTestAsOwner();
beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), toFake: ['Date'] }));
const CAR = '11111111-2222-4333-8444-555555555555';

afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('Manutenções, new look', () => {
  it('every order offered is one the server knows', () => {
    expect(MAINTENANCE_SORT_OPTIONS.map((o) => o.value).filter((v) => !SERVER_SORTS.includes(v))).toEqual([]);
  });

  it('follows the recipe, with the numbers of the server', async () => {
    const { el, kpi, tab } = await open();
    expectListRecipe(el, '/manutencoes/novo');
    expect(kpi('inProgress').textContent).toMatch(/Na oficina.*1.*Desde 20\/12/s);
    expect(kpi('done').textContent).toMatch(/3.*Desde 21\/11/s);
    expect(kpi('scheduled').textContent).toMatch(/26.*dez.*2.*Próxima em 26\/12/s);
    expect(kpi('spent').textContent).toMatch(/Custo.*1\.240.*Últimos 30 dias, pela empresa/s);
    expect(tab('Concluídas').textContent).toContain('3');
    expect([...el.querySelectorAll('[data-maintenance-note]')].map((n) => n.textContent)).toEqual([
      'Preventiva, desde 20/12',
      'Óleo e filtros, 26/12',
      'Corretiva, 09/12. Próxima em 21/03. Pago pelo motorista',
      'Óleo e filtros, 01/02/2025. Próxima venceu em 01/12',
    ]);
  });

  it('a number that fails is a dash, never zero, and the others stay', async () => {
    const service = maintenances();
    const query = service.query.getMockImplementation()!;
    service.query.mockImplementation((f) => (f.status === 'DONE' ? (throwError(() => new Error('500')) as never) : query(f)));
    const { kpi } = await open('/lista', service);
    expect(kpi('done').textContent).toContain('—');
    expect(kpi('inProgress').textContent).toContain('1');
  });

  it('filters come from the address and go back to it', async () => {
    const { service, tab, settle, router } = await open(`/lista?tipo=TIRE&veiculo=${CAR}&ordem=cost_desc&pagina=2`);
    expect(service.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'TIRE', vehicleId: CAR, sort: 'cost_desc', page: 1 }),
    );
    expect(tab('Todas').textContent!.trim()).toBe('Todas');
    tab('Agendadas').click();
    await settle();
    expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'SCHEDULED', type: 'TIRE', page: 0 }));
    expect(router.url).toContain('status=SCHEDULED');
    expect(router.url).not.toContain('pagina');
  });

  it('every action of today is in the row menu', async () => {
    const { menuOf } = await open();
    expect(menuOf(0)).toEqual(['Concluir', 'Editar', 'Cancelar manutenção', 'Excluir']);
    TestBed.resetTestingModule();
    expect((await open()).menuOf(2)).toEqual(['Editar', 'Excluir']);
  });

  it.each([
    ['Excluir', 'Excluir', 'remove', 'A manutenção pode ter sido excluída.'],
    ['Cancelar manutenção', 'Cancelar manutenção', 'cancel', 'A manutenção pode ter sido cancelada.'],
    ['Concluir', 'Concluir manutenção', 'conclude', 'A manutenção pode ter sido concluída.'],
  ] as const)('%s: one request for two taps, and a lost answer never says it was not done', async (action, confirm, call, words) => {
    const { pick, service, settle, el, notify } = await open();
    await pick(0, action);
    dialogButton(confirm).click();
    dialogButton(confirm)?.click();
    await settle();
    expect(service[call]).toHaveBeenCalledTimes(1);
    (service[call].mock.results[0].value as Subject<void>).error(new HttpErrorResponse({ status: 0 }));
    await settle();
    expect(el.textContent).toContain(words);
    expect(notify.error).not.toHaveBeenCalled();
  });

  const sending = (action: string, confirm: string, call: 'remove' | 'cancel' | 'conclude', row = 0) => async () => {
    const opened = await open();
    await opened.pick(row, action);
    await confirmDialog(opened, confirm);
    return { opened, notify: opened.notify, answer: opened.service[call].mock.results[0].value as Subject<unknown> };
  };

  it.each([
    ['Excluir', 'Excluir', 'remove', /^Manutenção Troca de óleo: .*excluída/],
    ['Cancelar manutenção', 'Cancelar manutenção', 'cancel', /^Manutenção Troca de óleo: .*cancelada/],
    ['Concluir', 'Concluir manutenção', 'conclude', /^Manutenção Troca de óleo: .*concluída/],
  ] as const)('%s: an answer after leaving is told with the name, or does nothing', (action, confirm, call, told) =>
    expectAnswerAfterLeaving(sending(action, confirm, call), told),
  );

  it.each([
    ['Excluir', 'Excluir', 'remove', 0, 1],
    ['Cancelar manutenção', 'Cancelar manutenção', 'cancel', 0, 1],
    // Its cost and date stay: the money is the same.
    ['Concluir', 'Concluir manutenção', 'conclude', 0, 0],
    // Paid by the driver: it was never in the money of the company.
    ['Excluir', 'Excluir', 'remove', 2, 0],
  ] as const)('%s (row %#): the numbers are read again, the money only when it can change', async (action, confirm, call, row, asked) => {
    const { opened, answer } = await sending(action, confirm, call, row)();
    const { service, dashboard, kpi, settle } = opened as Awaited<ReturnType<typeof open>>;
    service.query.mockClear();
    service.list.mockClear();
    dashboard.loadOverview.mockClear();
    answer.next(undefined);
    answer.complete();
    await settle();
    expect(service.list).toHaveBeenCalledTimes(1);
    expect(service.query).toHaveBeenCalledTimes(5);
    expect(dashboard.loadOverview).toHaveBeenCalledTimes(asked);
    expect(kpi('spent').textContent).toContain('1.240');
  });

  it('each situation is asked once, for its count and its day, and a failure is a dash', async () => {
    const { service } = await open();
    expect(service.query.mock.calls.map(([f]) => f.status)).toHaveLength(5);
    expect(new Set(service.query.mock.calls.map(([f]) => f.status)).size).toBe(5);
    expectOwnedErrors(service.query);
  });

  it('another filter on: the tabs show no count', async () => {
    expectTabsWithoutCounts((await open('/lista?tipo=TIRE')).el);
  });

  it('a car chosen in the address has its own numbers; without it, the company again', async () => {
    const { el, kpi, tab, service, dashboard, settle } = await open(`/lista?veiculo=${CAR}`);
    expect(dashboard.loadOverview).not.toHaveBeenCalled();
    expect(service.query.mock.calls.every(([f]) => f.vehicleId === CAR)).toBe(true);
    expect(kpi('spent').textContent).toMatch(/280.*Desde a compra/s);
    expect(tab('Concluídas').textContent).toContain('3');
    service.query.mockClear();
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Limpar filtros')!.click();
    await settle();
    expect(dashboard.loadOverview).toHaveBeenCalledTimes(1);
    expect(service.query.mock.calls.every(([f]) => !f.vehicleId)).toBe(true);
    expect(kpi('spent').textContent).toContain('1.240');
  });

  it("today's look never asks for the numbers of the new one, not even after a delete", async () => {
    const { harness, service, dashboard } = await open('/lista', maintenances(), MaintenancesList, false);
    const page = harness.routeDebugElement!.componentInstance as unknown as { askDelete(m: unknown): void; confirmDelete(): void };
    page.askDelete(ROWS[0]);
    page.confirmDelete();
    const answer = service.remove.mock.results[0].value as Subject<void>;
    answer.next();
    answer.complete();
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(service.query).not.toHaveBeenCalled();
    expect(dashboard.loadOverview).not.toHaveBeenCalled();
  });

  it('a refused reading stays in the dialog, and the next try works', async () => {
    const { pick, service, settle, el, notify } = await open();
    await pick(0, 'Concluir');
    dialogButton('Concluir manutenção').click();
    (service.conclude.mock.results[0].value as Subject<void>).error(
      new HttpErrorResponse({ status: 422, error: { message: 'Leitura menor que a atual.' } }),
    );
    await settle();
    expect(document.body.textContent).toContain('Leitura menor que a atual.');
    dialogButton('Concluir manutenção').click();
    const asked = service.query.mock.calls.length;
    const answer = service.conclude.mock.results[1].value as Subject<void>;
    answer.next();
    answer.complete();
    await settle();
    expect(notify.success).toHaveBeenCalledWith('Manutenção concluída.');
    expect(service.query.mock.calls.length).toBeGreaterThan(asked);
    expect(el.textContent).not.toContain('Leitura menor');
  });

  it('empty, no match and error are three different things', async () => {
    const service = maintenances([]);
    const { el, tab, settle } = await open('/lista', service);
    const list = () => el.querySelector('app-data-list')!.textContent;
    expect(list()).toMatch(/Nenhuma manutenção cadastrada.*Cadastrar manutenção/s);
    tab('Canceladas').click();
    await settle();
    expect(list()).toContain('Limpar filtros');
    service.error.set('Não foi possível carregar as manutenções.');
    await settle();
    expect(list()).toContain('Tentar');
  });

  it('one car: its own numbers, never the ones of the company', async () => {
    const { el, kpi, service, dashboard } = await open('/lista', maintenances(), OneCar);
    expect(dashboard.loadOverview).not.toHaveBeenCalled();
    expect(service.query.mock.calls.every(([f]) => f.vehicleId === 'v1')).toBe(true);
    expect(kpi('next').textContent).toMatch(/Próxima.*19\/02/s);
    expect(kpi('open').textContent).toMatch(/3.*1 na oficina/s);
    expect(kpi('spent').textContent).toMatch(/280.*Desde a compra/s);
    expect(el.textContent).toContain('TST-1A11, Fiat Argo');
  });

  it('a list that failed says no total, and trying again reads its numbers too', async () => {
    const opened = await open('/lista?status=DONE');
    await expectFailedList(opened, opened.service.error, opened.service.query);
  });

  it('a car in the address that is not an id is dropped: it would go into the path of the API', async () => {
    const { service } = await open('/lista?veiculo=../../x');
    for (const [filters] of [...service.list.mock.calls, ...service.query.mock.calls]) {
      expect(filters?.vehicleId).toBeUndefined();
    }
  });
});
