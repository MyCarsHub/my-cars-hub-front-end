import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  expectAnswerAfterLeaving,
  expectListRecipe,
  expectOwnedErrors,
  openListPage,
} from '../../components/lists/list-page.testing';
import { FleetFinanceService } from '../../services/fleet-finance.service';
import { NotificationService } from '../../services/notification.service';
import { VehicleIpvaService } from '../../services/vehicle-ipva.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { IpvaFleetFilters, IpvaFleetRow } from '../../types/fleet-finance.types';
import { IpvaFleet } from './ipva-fleet';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const row = (over: Partial<IpvaFleetRow>): IpvaFleetRow => ({
  vehicleId: 'v1', vehiclePlate: 'TST1B11', vehicleBrand: 'Hyundai', vehicleModel: 'HB20', year: 2026, totalCents: 210000,
  paidCents: 140000, openCents: 70000, installmentsCount: 3, paidCount: 2, overdueCount: 1, nextDueDate: '2026-12-16',
  status: 'OVERDUE', ...over,
});
const ROWS = [
  row({}),
  row({ vehicleId: 'v2', vehiclePlate: 'TST9A99', paidCents: 0, openCents: 210000, paidCount: 0, overdueCount: 2, nextDueDate: '2026-11-16' }),
  row({ vehicleId: 'v3', vehiclePlate: 'TST0A10', overdueCount: 0, nextDueDate: '2026-12-30', status: 'PENDING' }),
  row({ vehicleId: 'v4', vehiclePlate: 'TST3D13', paidCents: 210000, openCents: 0, paidCount: 3, overdueCount: 0, nextDueDate: null, status: 'PAID' }),
];
const SUMMARY = {
  year: 2026, vehiclesWithIpva: 12, totalCents: 2520000, paidCents: 1890000, openCents: 630000, overdueCount: 3,
  overdueCents: 210000, nextDueDate: '2026-12-30',
};
const COUNTS: Record<string, number> = { PENDING: 7, OVERDUE: 2, PAID: 3 };
const NEW_CAR = { id: 'v9', plate: 'TST9W87', brand: 'Toyota', model: 'Yaris', yearModel: 2024 };

/** `size: 1` is a count of a tab; the other call is the list on screen. */
const listCalls = (spy: ReturnType<typeof vi.fn>) =>
  spy.mock.calls.map(([f]) => f as IpvaFleetFilters).filter((f) => f.size !== 1);

async function open(url = '/lista', rows: IpvaFleetRow[] = ROWS, summary: object = SUMMARY) {
  const notify = { success: vi.fn(), error: vi.fn() };
  const fleet = {
    ipvaSummary: vi.fn((year: number, _c?: unknown): unknown => of({ ...summary, year })),
    ipvaList: vi.fn((f: IpvaFleetFilters, _c?: unknown): unknown =>
      of(
        f.size === 1
          ? { content: [], page: 0, size: 1, total: COUNTS[f.status!] }
          : { content: rows, page: f.page ?? 0, size: 20, total: rows.length },
      ),
    ),
    pickVehicles: vi.fn(() => of({ content: [NEW_CAR], page: 0, size: 50, total: 1 })),
  };
  const ipva = { generate: vi.fn((..._a: unknown[]) => new Subject<unknown>()) };
  const opened = await openListPage(
    IpvaFleet,
    url,
    [
      { provide: FleetFinanceService, useValue: fleet },
      { provide: VehicleIpvaService, useValue: ipva },
      { provide: VehiclesService, useValue: { list: () => of({ content: [], page: 0, size: 100, total: 0 }) } },
      { provide: NotificationService, useValue: notify },
    ],
  );
  const step = (words: string) =>
    [...opened.el.querySelectorAll<HTMLButtonElement>('app-period-stepper button')].find((b) =>
      b.getAttribute('aria-label')?.includes(words),
    )!;
  return { ...opened, fleet, ipva, notify, step };
}
const flat = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('IPVA, new look', () => {
  it('follows the recipe, with the numbers of the year from the server', async () => {
    const { el, kpi, tab, fleet } = await open();
    expectListRecipe(el, null);
    expect(el.textContent).toContain('12 veículos em 2026');
    expect(flat(kpi('total'))).toMatch(/25\.200.*12 veículos/);
    expect(flat(kpi('paid'))).toMatch(/18\.900.*75% do total/);
    expect(flat(kpi('open'))).toMatch(/6\.300.*Próximo em 30\/12/);
    expect(kpi('open').querySelector('[data-kpi-date]')!.textContent).toMatch(/30\s*dez/);
    expect(flat(kpi('overdue'))).toMatch(/3.*2\.100,00/);
    expect(flat(tab('Todos'))).toContain('12');
    expect(flat(tab('Em aberto'))).toContain('7');
    expectOwnedErrors(fleet.ipvaList);
    expectOwnedErrors(fleet.ipvaSummary);
  });

  it('a first open day that is already late is never called the next one', async () => {
    const { kpi } = await open('/lista', ROWS, { ...SUMMARY, nextDueDate: '2026-12-16' });
    expect(flat(kpi('open'))).toContain('Desde 16/12');
  });

  it('the row says what is paid, what is left and since when it is late', async () => {
    const { el } = await open();
    expect([...el.querySelectorAll('[data-ipva-note]')].map(flat)).toEqual([
      'Venceu em 16/12', '2 vencidas, desde 16/11', 'Próxima em 30/12', 'Tudo pago',
    ]);
    const cards = [...el.querySelectorAll('[data-card]')].map(flat);
    expect(cards[0]).toMatch(/TST-1B11.*700,00.*2 de 3 pagas.*Vencido/);
    // All paid: the amount beside the plate is the whole IPVA.
    expect(cards[3]).toMatch(/2\.100,00.*3 de 3 pagas.*Pago/);
    expect(el.querySelector('[data-ipva-open]')!.getAttribute('href')).toBe('/veiculos/v1/ipva?ipva=2026');
  });

  it('a tap on the row, outside the link, opens the IPVA of the vehicle in the year of the row', async () => {
    const { el, settle, router } = await open('/lista?ano=2025', [row({ year: 2025 })]);
    el.querySelector<HTMLElement>('[data-card] [data-ipva-note]')!.click();
    await settle();
    expect(router.url).toBe('/veiculos/v1/ipva?ipva=2025');
  });

  it('the row menu opens the installments of the same year', async () => {
    expect((await open()).menuOf(0)).toEqual(['Ver parcelas']);
  });

  it('year and situation come from the address; another year asks for everything again', async () => {
    const { fleet, step, settle, router } = await open('/lista?ano=2025&status=OVERDUE&pagina=2');
    expect(listCalls(fleet.ipvaList)[0]).toMatchObject({ year: 2025, status: 'OVERDUE', page: 1 });
    expect(fleet.ipvaSummary).toHaveBeenLastCalledWith(2025, expect.anything());
    step('ant').click();
    await settle();
    expect(listCalls(fleet.ipvaList).at(-1)).toMatchObject({ year: 2024, status: 'OVERDUE', page: 0 });
    expect(fleet.ipvaSummary).toHaveBeenLastCalledWith(2024, expect.anything());
    expect(router.url).toContain('ano=2024');
    // 2024 is the oldest year offered.
    expect(step('ant').disabled).toBe(true);
  });

  it('a tab goes to the server as a filter of the same year', async () => {
    const { fleet, tab, settle } = await open();
    tab('Vencidas').click();
    await settle();
    expect(listCalls(fleet.ipvaList).at(-1)).toMatchObject({ year: 2026, status: 'OVERDUE', page: 0 });
  });

  it('a late answer of another year never writes over the one on screen', async () => {
    const { fleet, step, settle, el } = await open();
    const late = new Subject<unknown>();
    fleet.ipvaList.mockReturnValueOnce(late);
    fleet.ipvaSummary.mockReturnValueOnce(late);
    step('Próximo').click();
    step('ant').click();
    await settle();
    late.next({ content: [row({ vehiclePlate: 'TST7X77' })], page: 0, size: 20, total: 1 });
    await settle();
    expect(el.textContent).not.toContain('TST-7X77');
  });

  it('the search goes to the server, never to the address, and hides the counts', async () => {
    const { el, fleet, settle, router, tab } = await open();
    const box = el.querySelector<HTMLInputElement>('app-list-toolbar input[type="search"]')!;
    box.value = 'hb20';
    box.dispatchEvent(new Event('input'));
    await new Promise((done) => setTimeout(done, 350));
    await settle();
    expect(listCalls(fleet.ipvaList).at(-1)).toMatchObject({ q: 'hb20', page: 0 });
    expect(router.url).not.toContain('hb20');
    expect(tab('Pagas').textContent).not.toMatch(/\d/);
  });

  it('an invalid amount never reaches the server', async () => {
    const { el, ipva, settle } = await open();
    el.querySelector<HTMLElement>('app-list-create button')!.click();
    await settle();
    document.querySelector<HTMLElement>('[data-testid="picker-option"]')!.click();
    await settle();
    const day = document.querySelector<HTMLInputElement>('#ipva-fleet-first-due')!;
    day.value = '2026-12-30';
    day.dispatchEvent(new Event('input', { bubbles: true }));
    document
      .querySelector<HTMLFormElement>('#ipva-fleet-form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
    expect(document.body.textContent).toContain('Informe o valor.');
    expect(ipva.generate).not.toHaveBeenCalled();
  });

  const generating = async () => {
    const opened = await open();
    opened.el.querySelector<HTMLElement>('app-list-create button')!.click();
    await opened.settle();
    expect(opened.fleet.pickVehicles).toHaveBeenCalledWith({ kind: 'withoutIpvaYear', year: 2026 }, expect.anything());
    document.querySelector<HTMLElement>('[data-testid="picker-option"]')!.click();
    await opened.settle();
    const type = (id: string, value: string) => {
      const field = document.querySelector<HTMLInputElement>(id)!;
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    };
    type('#ipva-fleet-total', '1000,00');
    type('#ipva-fleet-first-due', '2026-12-30');
    const form = document.querySelector<HTMLFormElement>('#ipva-fleet-form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await opened.settle();
    return { opened, notify: opened.notify, answer: opened.ipva.generate.mock.results[0].value as Subject<unknown> };
  };

  it('"Novo": one request for two taps, then the list and the numbers are read again', async () => {
    const { opened, answer, notify } = await generating();
    expect(opened.ipva.generate).toHaveBeenCalledTimes(1);
    expect(opened.ipva.generate).toHaveBeenCalledWith(
      'v9', 2026, { totalCents: 100000, installments: 3, firstDueDate: '2026-12-30' }, expect.anything(),
    );
    opened.fleet.ipvaSummary.mockClear();
    answer.next({});
    answer.complete();
    await opened.settle();
    expect(notify.success).toHaveBeenCalledWith('IPVA de TST-9W87 cadastrado.');
    expect(opened.fleet.ipvaSummary).toHaveBeenCalledTimes(1);
  });

  it('a lost answer never says the installments were not created', async () => {
    const { opened, answer, notify } = await generating();
    answer.error(new HttpErrorResponse({ status: 0 }));
    await opened.settle();
    expect(document.querySelector('[data-testid="bottom-sheet"]')!.textContent).toContain('As parcelas podem ter sido geradas.');
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('an answer that comes after leaving is told with the plate, or does nothing', () =>
    expectAnswerAfterLeaving(generating, /^IPVA de TST-9W87: .*podem ter sido geradas/));

  it('empty, no match and error are three different things', async () => {
    const { el, tab, settle, fleet } = await open('/lista', []);
    const list = () => flat(el.querySelector('app-data-list'));
    expect(list()).toMatch(/Nenhum IPVA lançado em 2026\..*Adicionar o primeiro IPVA/);
    tab('Pagas').click();
    await settle();
    expect(list()).toContain('Limpar filtros');
    fleet.ipvaList.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    tab('Vencidas').click();
    await settle();
    expect(list()).toContain('Tentar');
  });
});
