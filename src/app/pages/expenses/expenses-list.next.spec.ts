import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dialogButtons, expectListRecipe, openListPage } from '../../components/lists/list-page.testing';
import { ExpensesService } from '../../services/expenses.service';
import { NotificationService } from '../../services/notification.service';
import { VehiclesService } from '../../services/vehicles.service';
import { ExpensesList } from './expenses-list';
import { everyTestAsOwner } from '../../services/staff-access.testing';

everyTestAsOwner();

const CAR = '11111111-2222-4333-8444-555555555555';
const row = (over: object) => ({
  id: 'g1', category: 'FUEL', categoryLabel: 'Abastecimento', description: 'Abastecimento para entrega',
  vehicleId: CAR, vehicleLabel: 'TST0A10 · Chevrolet Onix', expenseDate: '2026-12-18', amountCents: 18000, ...over,
});
const ROWS = [
  row({}),
  row({ id: 'g2', category: 'WASHING', categoryLabel: 'Lavagem', description: 'Lavagem completa', expenseDate: '2026-12-14', amountCents: 6000 }),
  row({
    id: 'g3', category: 'ACCOUNTING_ADMIN', categoryLabel: 'Contador/administrativo', description: 'Contador de dezembro',
    vehicleId: null, vehicleLabel: null, expenseDate: '2026-12-06', amountCents: 35000,
  }),
];

const notes = { success: vi.fn(), error: vi.fn() };
const cars = {
  list: vi.fn(() => of({ content: [{ id: CAR, plate: 'TST0A10', brand: 'Chevrolet', model: 'Onix' }], page: 0, size: 100, total: 1 })),
  getOne: (id: string) => of({ id, plate: 'TST0A10', brand: 'Chevrolet', model: 'Onix' }),
};

async function open(url = '/lista', rows: unknown = of(ROWS)) {
  const service = {
    listMonth: vi.fn((..._a: unknown[]) => rows),
    remove: vi.fn((..._a: unknown[]): unknown => of(undefined)),
    undone$: new Subject<void>(),
  };
  const opened = await openListPage(ExpensesList, url, [
    { provide: ExpensesService, useValue: service },
    { provide: VehiclesService, useValue: cars },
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
});
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('Gastos, new look', () => {
  it('follows the recipe, with the sums of today and never a new one', async () => {
    const { el, kpi, tab } = await open();
    expectListRecipe(el, '/gastos/novo');
    expect(flat(kpi('total'))).toMatch(/590,00.*3 lançamentos/);
    expect(flat(kpi('company-wide'))).toMatch(/350,00.*Sem veículo/);
    // The server has no sum by car: the card counts, and shows no money.
    expect(flat(kpi('by-vehicle'))).toContain('2');
    expect(flat(kpi('by-vehicle'))).not.toContain('R$');
    // The name of the category breaks after the "/", never inside a word.
    expect(kpi('biggest').textContent).toContain('Contador/\u200badministrativo');
    expect(tab('Todas').textContent).toContain('3');
    expect(tab('Lavagem').textContent).toContain('1');
    expect([...el.querySelectorAll('[data-expense-note]')].map(flat)).toEqual([
      'Abastecimento, 18/12, TST-0A10',
      'Lavagem, 14/12, TST-0A10',
      'Contador/administrativo, 06/12, locadora toda',
    ]);
    expect(flat(el.querySelector('[data-expenses-sum]'))).toBe('Total do período: R$ 590,00');
  });

  it('the category filters the rows and their total, the cards stay of the month', async () => {
    const { el, kpi, tab, settle, router } = await open();
    tab('Lavagem').click();
    await settle();
    expect(el.querySelectorAll('[data-card]')).toHaveLength(1);
    expect(flat(el.querySelector('[data-expenses-sum]'))).toBe('Total com estes filtros: R$ 60,00');
    expect(flat(kpi('total'))).toContain('590,00');
    expect(router.url).toContain('categoria=WASHING');
  });

  it('month, category and car come from the address; the search never goes there', async () => {
    const { el, service, settle, router, step } = await open(
      `/lista?mes=2026-11&categoria=FUEL&vehicleId=${CAR}`,
    );
    expect(service.listMonth).toHaveBeenLastCalledWith('2026-11', CAR);
    expect(el.querySelectorAll('[data-card]')).toHaveLength(1);
    const box = el.querySelector<HTMLInputElement>('app-list-toolbar input[type="search"]')!;
    box.value = 'entrega';
    box.dispatchEvent(new Event('input'));
    await settle();
    expect(router.url).not.toContain('entrega');
    step('ant').click();
    await settle();
    expect(service.listMonth).toHaveBeenLastCalledWith('2026-10', CAR);
    expect(router.url).toContain('mes=2026-10');
    expect(router.url).not.toContain('categoria');
  });

  it('"Desfazer" reads the list again in the month, category and car on screen', async () => {
    const { service, settle, router } = await open(`/lista?mes=2026-11&categoria=FUEL&vehicleId=${CAR}`);
    service.listMonth.mockClear();
    service.undone$.next();
    await settle();
    expect(service.listMonth.mock.calls).toEqual([['2026-11', CAR]]);
    expect(router.url).toContain('mes=2026-11');
    expect(router.url).toContain('categoria=FUEL');
  });

  it('an address with a wrong month opens the current one', async () => {
    const { service } = await open('/lista?mes=2099-13');
    expect(service.listMonth).toHaveBeenLastCalledWith('2026-12', undefined);
  });

  it('a late answer of another month never writes over the one on screen', async () => {
    const answers: Subject<unknown>[] = [];
    const { el, service, settle, step } = await open('/lista', of([]));
    service.listMonth.mockImplementation(() => {
      const answer = new Subject<unknown>();
      answers.push(answer);
      return answer;
    });
    step('ant').click();
    await settle();
    step('ant').click();
    await settle();
    answers[1].next([ROWS[1]]);
    answers[0].next(ROWS);
    await settle();
    expect(el.querySelectorAll('[data-card]')).toHaveLength(1);
  });

  it('with one car there is no card that is always zero', async () => {
    const { el, kpi, service, settle } = await open(`/lista?vehicleId=${CAR}`, of(ROWS.slice(0, 2)));
    expect(el.querySelector('[data-kpi="company-wide"]')).toBeNull();
    expect(flat(kpi('count'))).toContain('2');
    expect(flat(kpi('last'))).toContain('18/12');
    expect(flat(el.querySelector('[data-vehicle-filter-chip]'))).toContain('TST-0A10, Chevrolet Onix');
    el.querySelector<HTMLElement>('[data-vehicle-filter-clear]')!.click();
    await settle();
    expect(service.listMonth).toHaveBeenLastCalledWith('2026-12', undefined);
  });

  it('every action of today is in the menu, and a double tap deletes once', async () => {
    const { openMenu, service, settle } = await open();
    const items = openMenu(0);
    expect(items.map(flat)).toEqual(['Editar', 'Excluir']);
    const answer = new Subject<void>();
    service.remove.mockReturnValue(answer);
    items[1].click();
    await settle();
    const confirm = () => dialogButtons().find((b) => b.textContent!.trim().startsWith('Exclui'));
    const button = confirm()!;
    button.click();
    button.click();
    await settle();
    expect(service.remove).toHaveBeenCalledTimes(1);
    answer.next();
    answer.complete();
    await settle();
    expect(notes.success).toHaveBeenCalledWith('Gasto excluído.');
    expect(service.listMonth).toHaveBeenCalledTimes(2);
  });

  it('a lost answer says it may have been deleted; one already gone leaves the list', async () => {
    const { el, pick, service, settle } = await open();
    const press = async () => {
      await pick(0, 'Excluir');
      dialogButtons().find((b) => b.textContent!.trim().startsWith('Exclui'))!.click();
      await settle();
    };
    service.remove.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await press();
    expect(el.textContent).toContain('O gasto pode ter sido excluído.');
    expect(service.listMonth).toHaveBeenCalledTimes(1);
    service.remove.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await press();
    expect(service.listMonth).toHaveBeenCalledTimes(2);
  });

  it('empty, no match and error are three different things', async () => {
    const empty = await open('/lista', of([]));
    expect(flat(empty.el.querySelector('app-data-list'))).toContain('Nenhum gasto em dezembro de 2026.');
    expect(empty.el.querySelector('[data-expenses-sum]')).toBeNull();
    TestBed.resetTestingModule();
    const none = await open('/lista?categoria=OTHER');
    expect(flat(none.el.querySelector('app-data-list'))).toContain('Limpar filtros');
    TestBed.resetTestingModule();
    const failed = await open('/lista', throwError(() => new HttpErrorResponse({ status: 500 })));
    expect(flat(failed.el.querySelector('app-data-list'))).toContain('Tentar');
    expect(flat(failed.kpi('total'))).toContain('—');
  });
});
