import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../services/ui-next.testing';
import { DataList, type DataListColumn } from './data-list/data-list';
import { ListKpiCards, type ListKpis } from './list-kpis/list-kpis';
import { tabsWithCounts } from './list-tabs';
import { ListFilterSelect, ListSummary, ListToolbar } from './list-toolbar/list-toolbar';
import { ListTotals } from './list-totals';
import { ListUrl, pageInstead } from './list-url';

afterEach(() => TestBed.resetTestingModule());

function urlWith(params: Record<string, string>) {
  const navigate = vi.fn().mockResolvedValue(true);
  TestBed.configureTestingModule({
    providers: [
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(params) } } },
      { provide: Router, useValue: { navigate, url: '/lista', currentNavigation: () => null, createUrlTree: () => ({}), serializeUrl: () => '/lista' } },
    ],
  });
  return { url: TestBed.runInInjectionContext(() => new ListUrl()), navigate };
}

describe('ListUrl', () => {
  it('reads text, flags, allowed values and a 0-based page', () => {
    const { url } = urlWith({ busca: ' argo ', vendidos: 'true', status: 'RENTED', ordem: 'x', pagina: '3' });
    expect(url.text('busca')).toBe('argo');
    expect(url.flag('vendidos')).toBe(true);
    expect(url.oneOf('status', ['', 'RENTED'], '')).toBe('RENTED');
    expect(url.oneOf('ordem', ['plate_asc'], 'plate_asc')).toBe('plate_asc');
    expect(url.page()).toBe(2);
  });

  it.each(['0', '-2', '1.5', 'abc', ''])('page "%s" is the first one', (pagina) => {
    expect(urlWith({ pagina }).url.page()).toBe(0);
  });

  it('saves only what is on, replacing the entry and keeping foreign parameters', () => {
    const { url, navigate } = urlWith({});
    url.save({ busca: '', status: 'RENTED', vendidos: false, pendentes: true }, 1);
    const extras = navigate.mock.calls[0][1];
    expect(extras.queryParams).toEqual({
      busca: null, status: 'RENTED', vendidos: null, pendentes: 'true', pagina: '2',
    });
    expect(extras.queryParamsHandling).toBe('merge');
    expect(extras.replaceUrl).toBe(true);
  });

  it('pageInstead: only an empty page past the end is replaced, by the last one', () => {
    expect(pageInstead({ content: [], total: 40, size: 20 }, 2)).toBe(1);
    expect(pageInstead({ content: [], total: 0, size: 20 }, 2)).toBeNull();
    expect(pageInstead({ content: [1], total: 40, size: 20 }, 1)).toBeNull();
    expect(pageInstead({ content: [], total: 5, size: 20 }, 0)).toBeNull();
  });
});

describe('ListTotals', () => {
  it('one failed source is null and does not take the others', () => {
    const totals = TestBed.runInInjectionContext(() => new ListTotals<'a' | 'b'>());
    expect(totals.loading()).toBe(true);
    totals.load({ a: of(3), b: throwError(() => new Error('500')) });
    expect(totals.of('a')).toBe(3);
    expect(totals.of('b')).toBeNull();
    expect(totals.loading()).toBe(false);
  });

  it('a second load keeps the numbers until the new ones arrive and drops the late answer', () => {
    const totals = TestBed.runInInjectionContext(() => new ListTotals<'a'>());
    totals.load({ a: of(3) });
    const late = new Subject<number>();
    totals.load({ a: late });
    expect(totals.of('a')).toBe(3);
    expect(totals.loading()).toBe(false);
    totals.load({ a: of(2) });
    late.next(9);
    expect(totals.of('a')).toBe(2);
  });

  it('only what is given is asked again; the rest keeps its number or its request', () => {
    const totals = TestBed.runInInjectionContext(() => new ListTotals<'a' | 'b'>());
    const slow = new Subject<number>();
    totals.load({ a: of(3), b: slow });
    totals.load({ a: of(4) });
    expect(totals.of('a')).toBe(4);
    expect(totals.loading()).toBe(true);
    slow.next(7);
    expect(totals.of('b')).toBe(7);
    expect(totals.loading()).toBe(false);
    totals.clear();
    expect(totals.of('b')).toBeNull();
    expect(totals.loading()).toBe(true);
  });
});

describe('tabsWithCounts', () => {
  it('hides the counts beside a filtered list', () => {
    const options = [{ value: 'A', label: 'Ativos' }];
    expect(tabsWithCounts(options, () => 4, true)[0].count).toBe(4);
    expect(tabsWithCounts(options, () => 4, false)[0].count).toBeNull();
  });
});

const CARDS: ListKpis = [
  { key: 'a', label: 'Um', icon: 'car', value: 12 },
  { key: 'b', label: 'Dois', icon: 'key', value: 0 },
  { key: 'c', label: 'Três', icon: 'clock', value: 12345, format: 'brl-cents' },
  { key: 'd', label: 'Quatro', icon: 'alert', value: null },
];

@Component({
  imports: [ListToolbar, ListSummary, ListKpiCards, ListFilterSelect],
  template: `
    <app-list-toolbar [statusOptions]="tabs" [status]="''" [filtersActive]="date() !== ''">
      <label listFilters>Até <input type="date" listFilterSelect [value]="date()" /></label>
      <app-list-kpis listSummary [cards]="cards" />
    </app-list-toolbar>
  `,
})
class ToolbarHost {
  readonly cards = CARDS;
  readonly tabs = [{ value: '', label: 'Todos' }];
  readonly date = signal('');
}

describe('toolbar with the four cards', () => {
  function render(on: boolean) {
    if (on) TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    const fixture = TestBed.createComponent(ToolbarHost);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('order: search row, cards, tabs; zero is a number, a failed source is a dash', () => {
    const { el } = render(true);
    const top = el.querySelector('[data-list-top]')!;
    const cards = el.querySelector('app-list-kpis')!;
    const tabs = el.querySelector('app-filter-chip-group')!;
    expect(top.compareDocumentPosition(cards) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cards.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(el.querySelector('[data-kpi="b"]')!.textContent).toContain('0');
    expect(el.querySelector('[data-kpi="d"]')!.textContent).toContain('—');
    expect(el.querySelector('[data-kpi="c"]')!.textContent).toMatch(/R\$\s123,45/);
  });

  it('the day on a white card is black, and on the others white', () => {
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    const fixture = TestBed.createComponent(ListKpiCards);
    fixture.componentRef.setInput('cards', CARDS.map((card) => ({ ...card, date: '2026-12-26' })));
    fixture.detectChanges();
    const days = [...fixture.nativeElement.querySelectorAll('[data-kpi-date]')] as HTMLElement[];
    expect(days.map((d) => d.classList.contains('bg-black'))).toEqual([false, true, false, false]);
  });

  it('a date counts as a filter while it holds a day', () => {
    const { fixture, el } = render(true);
    fixture.componentInstance.date.set('2026-12-31');
    fixture.detectChanges();
    fixture.detectChanges();
    expect(el.querySelector('app-filter-button')!.textContent).toContain('1');
  });

  it("today's look gains nothing, not even an empty wrapper", () => {
    const { el } = render(false);
    expect(el.querySelector('[data-list-summary]')).toBeNull();
    expect(el.querySelector('app-list-kpis')).toBeNull();
  });
});

interface Row { id: string; plate: string; driver: string; deposit: number | null; status: string }

describe('data list, phone row', () => {
  const columns: DataListColumn<Row>[] = [
    { key: 'plate', header: 'Placa', value: (r) => r.plate, primary: true },
    { key: 'driver', header: 'Motorista', value: (r) => r.driver, card: 'below' },
    { key: 'deposit', header: 'Caução', kind: 'money-cents', value: (r) => r.deposit, card: 'line', cardLabel: 'Caução' },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status, tone: () => 'green' },
  ];

  it('below, then the line with the chip first; a label where asked; nothing for an absent value', () => {
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    const fixture = TestBed.createComponent(DataList<Row>);
    fixture.componentRef.setInput('columns', columns);
    fixture.componentRef.setInput('rows', [
      { id: '1', plate: 'TST-1A11', driver: 'Ana', deposit: 50000, status: 'Ativo' },
      { id: '2', plate: 'TST-2B22', driver: 'Beto', deposit: null, status: 'Ativo' },
    ]);
    fixture.detectChanges();
    const [first, second] = [...fixture.nativeElement.querySelectorAll('[data-card]')] as HTMLElement[];
    expect(first.querySelector('[data-card-below]')!.textContent!.trim()).toBe('Ana');
    const line = first.querySelector('[data-card-line]')!;
    expect(line.children[0].querySelector('app-status-chip')).not.toBeNull();
    expect(line.children[1].textContent!.replace(/\s+/g, ' ').trim()).toMatch(/^Caução R\$\s500,00$/);
    expect(second.querySelector('[data-card-line]')!.children).toHaveLength(1);
  });
});
