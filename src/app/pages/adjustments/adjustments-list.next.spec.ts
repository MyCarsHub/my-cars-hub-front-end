import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectListRecipe, openListPage } from '../../components/lists/list-page.testing';
import { AdjustmentsService } from '../../services/adjustments.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import type { AdjustmentListQuery } from '../../types/adjustment.types';
import { AdjustmentsList } from './adjustments-list';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const row = (over: object) => ({
  id: 'a1', driverId: '22222222-3333-4444-8555-666666666666', driverName: 'Anderson Exemplo da Silva', description: 'Pedágio de novembro',
  amountCents: 18000, dueDate: '2026-12-18', status: 'PENDING', pixAvailable: true, rentalId: 'r1', chargeId: 'c1', ...over,
});
const ROWS = [
  row({}),
  row({ id: 'a2', driverName: 'Beatriz Modelo Ferreira', description: 'Lavagem na devolução', amountCents: 24000, dueDate: '2026-12-27' }),
  row({ id: 'a3', driverName: 'Carlos Fictício de Souza', description: 'Combustível faltando', dueDate: '2026-12-12', status: 'PAID' }),
];
const answer = (rows: unknown[] = ROWS, total = rows.length) => ({
  month: '2026-12',
  summary: {
    toReceiveCents: 24000, toReceiveCount: 1, toReceiveDrivers: 1,
    receivedCents: 15000, receivedCount: 1, overdueCents: 18000, overdueCount: 1,
  },
  statusCounts: { all: total, pending: 1, overdue: 1, paid: 1, canceled: 0 },
  page: { content: rows, page: 0, size: 20, total },
});
const notes = { success: vi.fn(), error: vi.fn() };
/** 101 drivers in pages of 100, like the server gives them. */
const drivers = {
  list: vi.fn(({ page = 0 }: { page?: number }, _options?: object) =>
    of({ content: [{ id: page ? 'd101' : '22222222-3333-4444-8555-666666666666', name: page ? 'ZULEICA MODELO' : 'ANDERSON EXEMPLO' }], page, size: 100, total: 101 }),
  ),
};

async function open(url = '/lista', first: unknown = of(answer())) {
  const service = {
    list: vi.fn((_q: AdjustmentListQuery): unknown => first),
    pix: vi.fn((..._a: unknown[]): unknown => of('pix-code')),
  };
  const opened = await openListPage(AdjustmentsList, url, [
    { provide: AdjustmentsService, useValue: service },
    { provide: DriverService, useValue: drivers },
    { provide: NotificationService, useValue: notes },
  ]);
  const step = (words: string) =>
    [...opened.el.querySelectorAll<HTMLButtonElement>('app-period-stepper button')].find((b) =>
      b.getAttribute('aria-label')?.includes(words),
    )!;
  return { ...opened, service, step };
}
const flat = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), toFake: ['Date'] });
  notes.success.mockClear();
  notes.error.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('Ajustes, new look', () => {
  it('follows the recipe, with the numbers of the server', async () => {
    const { el, kpi, tab } = await open();
    expectListRecipe(el, '/ajustes/novo');
    expect(flat(kpi('to-receive'))).toMatch(/240,00.*1 a vencer/);
    expect(flat(kpi('received'))).toMatch(/150,00.*No mês, 1 ajuste/);
    expect(flat(kpi('overdue'))).toMatch(/180,00.*1 ajuste/);
    expect(flat(kpi('drivers'))).toMatch(/1.*Com ajuste a vencer/);
    expect(tab('Todos').textContent).toContain('3');
    expect(tab('Cancelados').textContent).toContain('0');
    expect([...el.querySelectorAll('[data-adjustment-note]')].map(flat)).toEqual([
      'Venceu em 18/12', 'Vence em 27/12', 'Vencia em 12/12',
    ]);
    expect([...el.querySelectorAll('[data-card] [data-adjustment-status]')].map(flat)).toEqual([
      'Atrasada', 'Pendente', 'Paga',
    ]);
  });

  it('month, situation and driver come from the address; the search never goes there', async () => {
    const { el, service, settle, router, step } = await open(
      '/lista?mes=2026-11&status=OVERDUE&motorista=22222222-3333-4444-8555-666666666666',
    );
    expect(service.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ month: '2026-11', status: 'OVERDUE', driverId: '22222222-3333-4444-8555-666666666666', page: 0 }),
    );
    const box = el.querySelector<HTMLInputElement>('app-list-toolbar input[type="search"]')!;
    box.value = 'Anderson';
    box.dispatchEvent(new Event('input'));
    await vi.waitFor(() =>
      expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'Anderson' })),
    );
    await settle();
    expect(router.url).not.toContain('Anderson');
    step('ant').click();
    await settle();
    expect(service.list).toHaveBeenLastCalledWith(expect.objectContaining({ month: '2026-10' }));
    expect(router.url).toContain('mes=2026-10');
  });

  it('a late answer of another month never writes over the one on screen', async () => {
    const { el, service, settle, step } = await open();
    const late: Subject<unknown>[] = [];
    service.list.mockImplementation(() => {
      const one = new Subject<unknown>();
      late.push(one);
      return one;
    });
    step('ant').click();
    await settle();
    step('ant').click();
    await settle();
    late[1].next(answer([ROWS[2]]));
    late[0].next(answer());
    await settle();
    expect(el.querySelectorAll('[data-card]')).toHaveLength(1);
  });

  it('the filter has every driver, also after the first hundred', async () => {
    const { el, settle } = await open();
    el.querySelector<HTMLElement>('app-filter-button button')!.click();
    await settle();
    const options = [...document.querySelectorAll('[data-list-selects] option')].map(flat);
    expect(options).toEqual(['Todos', 'Anderson Exemplo', 'Zuleica Modelo']);
    expect(drivers.list).toHaveBeenLastCalledWith(expect.anything(), { apart: true });
  });

  it('what was paid does not offer its Pix', async () => {
    const { menuOf } = await open();
    expect(menuOf(2)).toEqual(['Ver ajuste']);
  });

  it('what can still be paid offers its Pix, and a double tap asks once', async () => {
    const written = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: written } });
    const { openMenu, service, settle } = await open();
    const code = new Subject<string>();
    service.pix.mockReturnValue(code);
    const items = openMenu(0);
    expect(items.map(flat)).toEqual(['Ver ajuste', 'Copiar Pix copia-e-cola']);
    const button = items[1];
    button.click();
    button.click();
    await settle();
    expect(service.pix).toHaveBeenCalledTimes(1);
    expect(service.pix).toHaveBeenCalledWith('r1', 'c1', expect.anything());
    code.next('pix-code');
    await vi.waitFor(() => expect(notes.success).toHaveBeenCalledWith('Pix copia-e-cola copiado.'));
    expect(written).toHaveBeenCalledWith('pix-code');
    vi.unstubAllGlobals();
  });

  it('a Pix that fails is said once', async () => {
    const { pick, service } = await open();
    service.pix.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    await pick(0, 'Copiar Pix copia-e-cola');
    expect(notes.error).toHaveBeenCalledTimes(1);
  });

  it('empty, no match and error are three different things', async () => {
    const empty = await open('/lista', of(answer([])));
    expect(flat(empty.el.querySelector('app-data-list'))).toContain('Nenhum ajuste em dezembro de 2026.');
    TestBed.resetTestingModule();
    const none = await open('/lista?status=PAID', of(answer([])));
    expect(flat(none.el.querySelector('app-data-list'))).toContain('Limpar filtros');
    TestBed.resetTestingModule();
    const failed = await open('/lista', throwError(() => new HttpErrorResponse({ status: 500 })));
    expect(flat(failed.el.querySelector('app-data-list'))).toContain('Tentar');
    expect(flat(failed.kpi('to-receive'))).toContain('—');
  });
});
