import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DockStore } from '../../components/core/dock/dock.store';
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
import { DriverService } from '../../services/driver.service';
import { FineLookupSettingsService } from '../../services/fine-lookup-settings.service';
import { FineLookupService } from '../../services/fine-lookup.service';
import { FinesService } from '../../services/fines.service';
import { ImpersonationService } from '../../services/impersonation.service';
import { NotificationService } from '../../services/notification.service';
import { SessionService } from '../../services/session.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { FineLookupSettings } from '../../types/fine-lookup-settings.types';
import type { FineFilters } from '../../types/fine.types';
import { lookupSettings } from './lookup/fine-lookup.testing';
import { FinesList } from './fines-list';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const FINES = [
  { id: 'f1', vehicleId: 'v1', driverId: 'd1', description: 'Avanço de sinal', infractionDate: '2026-01-05T08:00:00', amountCents: 13016, severity: 'MEDIA', status: 'PENDING', dueDate: '2020-02-05', rentalId: 'r1', responsibilityPending: true },
  { id: 'f2', vehicleId: 'v9', driverId: null, description: 'Rodízio', infractionDate: '2026-01-05T08:00:00', amountCents: null, severity: 'LEVE', status: 'PAID', dueDate: null, rentalId: null },
];
const SUMMARY = {
  openCount: 4, openCents: 74902, passedToDriverCount: 3, passedToDriverCents: 71710, dueSoonCount: 1, dueSoonCents: 29347,
  paidThisMonthCount: 0, paidThisMonthCents: 0, responsibilityPendingCount: 1, responsibilityPendingCents: 19523,
  driverAssumedCount: 3, driverAssumedCents: 71710, driverAssumedPaidCents: 0,
};
const CARS = [{ id: 'v1', plate: 'TST1A11', brand: 'Fiat', model: 'Argo', type: 'CAR' }];

function fines(rows: unknown[] = FINES) {
  const count = (f: FineFilters): number =>
    f.status === 'PENDING' ? 4 : f.status || f.paidBy || f.dueWithinDays || f.responsibilityPending ? 1 : 6;
  return {
    items: signal(rows),
    loading: signal(false),
    error: signal<string | null>(null),
    page: signal(0),
    size: signal(20),
    total: signal(rows.length),
    list: vi.fn((_f?: FineFilters) => of({ content: rows, page: 0, size: 20, total: rows.length })),
    query: vi.fn((f: FineFilters) => of({ content: [{ ...FINES[0], dueDate: '2026-12-27' }], page: 0, size: 1, total: count(f) })),
    summary: vi.fn(() => of(SUMMARY)),
    remove: vi.fn((_id: string) => new Subject<void>()),
  };
}

@Component({ imports: [FinesList], template: '<app-fines-list vehicleIdPrefilter="v1" />' })
class OneCar {}

async function open(url = '/lista', service = fines(), page: typeof FinesList | typeof OneCar = FinesList, newLook = true, lookup?: FineLookupSettings) {
  const notify = { push: vi.fn(), success: vi.fn(), error: vi.fn() };
  const opened = await openListPage(page, url, [
    { provide: FinesService, useValue: service },
    { provide: FineLookupSettingsService, useValue: { get: () => (lookup ? of(lookup) : throwError(() => new Error('off'))) } },
    { provide: SessionService, useValue: { getCompanyRoleFromToken: () => 'OWNER', getItem: () => null, setItem: vi.fn(), removeItem: vi.fn(), clears: 0 } },
    { provide: ImpersonationService, useValue: { active: signal(false) } },
    { provide: FineLookupService, useValue: { usage: () => throwError(() => new Error('off')), vehicle: () => throwError(() => new Error('off')) } },
    { provide: VehiclesService, useValue: { list: () => of({ content: CARS }), getOne: () => of({ id: 'v1', ownerId: null }), getGerenciaSummary: () => of({ fines: { openCount: 2, openAmountCents: 26032 } }) } },
    { provide: DriverService, useValue: { list: () => of({ content: [{ id: 'd1', name: 'CARLOS MENEZES' }] }) } },
    { provide: NotificationService, useValue: notify },
  ], newLook);
  return { ...opened, service, notify };
}

const CAR = '11111111-2222-4333-8444-555555555555';

afterEach(() => TestBed.resetTestingModule());

describe('Multas, new look', () => {
  it('follows the recipe, with the numbers of the server', async () => {
    const { el, kpi, tab } = await open();
    expectListRecipe(el, '/multas/novo');
    expect(kpi('open').textContent).toMatch(/Em aberto.*749.*4 multas/s);
    expect(kpi('driver').textContent).toMatch(/717.*3 multas repassadas/s);
    expect(kpi('decide').textContent).toContain('195,23');
    expect(kpi('dueSoon').textContent).toMatch(/27.*dez.*293,47, em 27\/12/s);
    expect(tab('Em aberto').textContent).toContain('4');
    expect(el.querySelector('[data-fine-note]')!.textContent).toBe('Venceu em 05/02, com Carlos');
    expect(el.querySelectorAll('[data-fine-note]')[1].textContent).toBe('Sem vencimento, sem motorista');
  });

  it('a summary that fails is a dash, never zero, and the tabs stay', async () => {
    const service = { ...fines(), summary: vi.fn(() => throwError(() => new Error('500'))) };
    const { kpi, tab } = await open('/lista', service as never);
    expect(kpi('open').textContent).toContain('—');
    expect(kpi('decide').textContent).toContain('—');
    expect(tab('Todas').textContent).toContain('6');
  });

  it.each([
    ['open', { status: 'PENDING' }],
    ['driver', { paidBy: 'DRIVER' }],
    ['decide', { responsibilityPending: true }],
    ['dueSoon', { status: 'PENDING', dueWithinDays: 7, sort: 'due_date_asc' }],
  ] as const)('the card %s filters the list, and pressed again shows everything', async (key, filters) => {
    const { kpi, service, settle } = await open();
    expect(kpi(key).getAttribute('aria-pressed')).toBe('false');
    kpi(key).click();
    await settle();
    expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining(filters));
    expect(kpi(key).getAttribute('aria-pressed')).toBe('true');
    kpi(key).click();
    await settle();
    const last = service.list.mock.lastCall![0]!;
    expect([last.status, last.paidBy, last.dueWithinDays, last.responsibilityPending]).toEqual([
      undefined, undefined, undefined, undefined,
    ]);
    expect(last.sort).toBe('infraction_date_desc');
  });

  it('a tab turns off the filter of a card', async () => {
    const { kpi, tab, service, settle } = await open();
    kpi('dueSoon').click();
    await settle();
    expect(tab('Todas').getAttribute('aria-checked')).toBe('false');
    tab('Pagas').click();
    await settle();
    expect(service.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'PAID', dueWithinDays: undefined, sort: 'infraction_date_desc' }),
    );
  });

  it('sorting by due date alone does not say the 7 days are on', async () => {
    const { kpi } = await open('/lista?status=PENDING&ordem=due_date_asc');
    expect(kpi('dueSoon').getAttribute('aria-pressed')).toBe('false');
    expect(kpi('open').getAttribute('aria-pressed')).toBe('true');
  });

  it('filters come back from the address; the search, that may be a name, never goes there', async () => {
    const { service, router, el, settle } = await open(
      `/lista?cartao=vencendo&gravidade=MEDIA&de=2026-01-01&ate=2026-02-01&veiculo=${CAR}&ordem=due_date_asc&pagina=2`,
    );
    expect(service.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ dueWithinDays: 7, severity: 'MEDIA', from: '2026-01-01', to: '2026-02-01', vehicleId: CAR, page: 1 }),
    );
    vi.useFakeTimers();
    const box = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    box.value = 'carlos';
    box.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(300);
    vi.useRealTimers();
    await settle();
    expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'carlos', page: 0 }));
    expect(service.list.mock.calls.filter(([f]) => f?.q === 'carlos')).toHaveLength(1);
    expect(router.url).not.toContain('carlos');
  });

  it('every action of today is in the row menu', async () => {
    const { menuOf } = await open();
    expect(menuOf(0)).toEqual(['Decidir quem paga', 'Cobrar do motorista', 'Marcar como paga', 'Editar', 'Excluir']);
    TestBed.resetTestingModule();
    expect((await open()).menuOf(1)).toEqual(['Editar', 'Excluir']);
  });

  it('one delete for two taps, and a lost answer never says it was not deleted', async () => {
    const { pick, service, settle, el, notify } = await open();
    await pick(0, 'Excluir');
    const confirm = () => dialogButtons().find((b) => b.textContent!.trim() === 'Excluir')!;
    confirm().click();
    confirm().click();
    await settle();
    expect(service.remove).toHaveBeenCalledTimes(1);
    const answer = service.remove.mock.results[0].value as Subject<void>;
    answer.error(new HttpErrorResponse({ status: 0 }));
    await settle();
    expect(el.textContent).toContain('A multa pode ter sido excluída.');
    expect(notify.error).not.toHaveBeenCalled();
  });

  const removing = async () => {
    const opened = await open();
    await opened.pick(0, 'Excluir');
    await confirmDialog(opened, 'Excluir');
    return { opened, notify: opened.notify, answer: opened.service.remove.mock.results[0].value as Subject<unknown> };
  };

  it('an answer that comes after leaving is told with the name of the fine, or does nothing', () =>
    expectAnswerAfterLeaving(removing, /^Multa Avanço de sinal, de .*pode ter sido excluída/));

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

  it.each(['gravidade=MEDIA', 'de=2026-01-01'])('%s: the tabs show no count', async (filter) => {
    expectTabsWithoutCounts((await open(`/lista?${filter}`)).el);
  });

  it('a number that fails has its own dash, never a notice', async () => {
    const { service } = await open();
    expectOwnedErrors(service.query);
  });

  it("today's look never asks for the numbers of the new one, not even after a delete", async () => {
    const { harness, service } = await open('/lista', fines(), FinesList, false);
    const page = harness.routeDebugElement!.componentInstance as unknown as { askDelete(f: unknown): void; confirmDelete(): void };
    page.askDelete(FINES[0]);
    page.confirmDelete();
    const answer = service.remove.mock.results[0].value as Subject<void>;
    answer.next();
    answer.complete();
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(service.query).not.toHaveBeenCalled();
  });

  it('empty, no match and error are three different things', async () => {
    const service = fines([]);
    const { el, tab, settle } = await open('/lista', service);
    expect(el.querySelector('app-data-list')!.textContent).toMatch(/Nenhuma multa cadastrada.*Pode existir multa/s);
    tab('Pagas').click();
    await settle();
    expect(el.querySelector('app-data-list')!.textContent).toContain('Limpar filtros');
    service.error.set('Não foi possível carregar as multas.');
    await settle();
    expect(el.querySelector('app-data-list')!.textContent).toContain('Tentar');
  });

  it('with the lookup off in the platform, an empty list is as before, button included', async () => {
    const { el, settle } = await open('/lista', fines([]), FinesList, true, lookupSettings({ lookupEnabled: false }));
    await settle();
    const list = el.querySelector('app-data-list')!;
    expect(list.textContent).toContain('Nenhuma multa cadastrada.');
    expect(list.textContent).not.toContain('Pode existir');
    expect(list.querySelector('a[href="/multas/novo"]')!.textContent!.trim()).toBe('Cadastrar multa');
  });

  it('who may turn the automatic lookup on sees it first, and "Nova multa" gives the orange away', async () => {
    const off = lookupSettings({ frequency: 'NONE', effectiveFrequency: 'NONE' });
    const { el, settle } = await open('/lista', fines(), FinesList, true, off);
    await settle();
    const create = () => el.querySelector<HTMLElement>('app-list-create a')!;
    const offer = el.querySelector('[data-lookup-offer]')!;
    expect(offer.compareDocumentPosition(el.querySelector('app-list-kpis')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(create().textContent!.trim()).toBe('Cadastrar à mão');
    expect(create().className).not.toContain('bg-primary');
    expect(create().getAttribute('href')).toBe('/multas/novo');

    TestBed.resetTestingModule();
    const on = await open('/lista', fines(), FinesList, true, lookupSettings());
    await on.settle();
    const orange = on.el.querySelector<HTMLElement>('app-list-create a')!;
    expect(orange.textContent!.trim()).toBe('Nova');
    expect(orange.className).toContain('bg-primary');
  });

  it('a car chosen in the address has its own numbers; without it, the company again', async () => {
    const { el, kpi, tab, service, settle } = await open(`/lista?veiculo=${CAR}`);
    expect(service.summary).not.toHaveBeenCalled();
    expect(service.query.mock.calls.every(([f]) => f.vehicleId === CAR)).toBe(true);
    expect(kpi('open').textContent).toMatch(/260.*2 multas/s);
    expect(tab('Em aberto').textContent).toContain('4');
    service.query.mockClear();
    tab('Pagas').click();
    await settle();
    expect(service.query).not.toHaveBeenCalled();
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Limpar filtros')!.click();
    await settle();
    expect(service.summary).toHaveBeenCalledTimes(1);
    expect(service.query.mock.calls.every(([f]) => !f.vehicleId)).toBe(true);
    expect(kpi('open').textContent).toMatch(/749.*4 multas/s);
  });

  it('one car: its own counts, never the numbers of the company', async () => {
    const { el, kpi, service } = await open('/lista', fines(), OneCar);
    expect(service.summary).not.toHaveBeenCalled();
    expect(service.query.mock.calls.every(([f]) => f.vehicleId === 'v1')).toBe(true);
    expect(kpi('open').textContent).toMatch(/260.*2 multas/s);
    expect(kpi('driver').textContent).not.toContain('R$');
    expect(el.querySelector('h1')!.textContent).toContain('Lista de multas');
    expect(el.textContent).toContain('TST-1A11, Fiat Argo');
    const dock = TestBed.inject(DockStore);
    expect(dock.offer()).toBeNull();
    dock.head.set('detail');
    TestBed.tick();
    expect(dock.offer()!.label()).toBe('Nova multa');
  });

  it('a list that failed says no total, and trying again reads its numbers too', async () => {
    const opened = await open('/lista?status=PAID');
    await expectFailedList(opened, opened.service.error, opened.service.query);
  });

  it('a car in the address that is not an id is dropped: it would go into the path of the API', async () => {
    const { service } = await open('/lista?veiculo=../../x');
    for (const [filters] of [...service.list.mock.calls, ...service.query.mock.calls]) {
      expect(filters?.vehicleId).toBeUndefined();
    }
  });
});
