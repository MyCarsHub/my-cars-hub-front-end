import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { DataList, type DataListColumn, DataListLeading } from './data-list';
import type { DataListWords } from './data-list-state';

interface Row {
  id: string;
  day: string;
  what: string;
  cents: number | null;
}

const ROWS: Row[] = [
  { id: '1', day: 'Hoje', what: 'Deu baixa', cents: 60000 },
  { id: '2', day: 'Hoje', what: 'Mudou o carro', cents: null },
  { id: '3', day: 'Ontem', what: 'Excluiu um gasto', cents: 14000 },
];

@Component({
  imports: [DataList, DataListLeading],
  template: `
    <app-data-list
      [columns]="columns()"
      [rows]="rows"
      [groupOf]="grouped() ? dayOf : null"
      [error]="error()"
      emptyText="Nada."
    >
      <ng-template dataListLeading let-card="card"
        ><i data-picture>{{ card ? 'phone' : 'table' }}</i></ng-template
      >
    </app-data-list>
  `,
})
class Host {
  readonly rows = ROWS;
  readonly grouped = signal(true);
  readonly error = signal<DataListWords | null>(null);
  readonly blank = signal(true);
  readonly columns = (): DataListColumn<Row>[] => [
    { key: 'what', header: 'O que fez', value: (r) => r.what, primary: true },
    {
      key: 'cents',
      header: 'Valor',
      kind: 'money-cents',
      value: (r) => r.cents,
      card: 'end',
      blank: this.blank(),
    },
  ];
  readonly dayOf = (row: Row): string => row.day;
}

function render(set: (host: Host) => void = () => undefined): HTMLElement {
  TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
  const fixture = TestBed.createComponent(Host);
  set(fixture.componentInstance);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}
const words = (el: HTMLElement, css: string): string[] =>
  [...el.querySelectorAll(css)].map((n) => n.textContent!.trim());

describe('DataList, groups and blank columns', () => {
  it('says the group once, above its first row, in the table and on the phone', () => {
    const el = render();
    expect(words(el, 'tr[data-group]')).toEqual(['Hoje', 'Ontem']);
    expect(words(el, 'li[data-group]')).toEqual(['Hoje', 'Ontem']);
    expect(el.querySelector('tr[data-group] th')!.getAttribute('colspan')).toBe('2');
    const second = el.querySelectorAll('li[data-group]')[1];
    expect(second.nextElementSibling!.textContent).toContain('Excluiu um gasto');
    expect(el.querySelectorAll('[data-row]')).toHaveLength(3);
  });

  it('a list without groups has none', () => {
    expect(render((h) => h.grouped.set(false)).querySelector('[data-group]')).toBeNull();
  });

  it('a blank column has no dash: empty in the table, out of the phone row', () => {
    const el = render();
    const card = el.querySelectorAll('[data-card]')[1];
    expect(card.querySelector('[data-card-end]')).toBeNull();
    expect(el.querySelectorAll('[data-row]')[1].textContent).not.toMatch(/[—–-]/);
    expect(el.querySelectorAll('[data-card]')[0].textContent).toContain('600,00');
  });

  it('any other column keeps the dash', () => {
    const el = render((h) => h.blank.set(false));
    expect(el.querySelectorAll('[data-card]')[1].querySelector('[data-card-end]')).not.toBeNull();
  });

  it('the picture knows when it is in a phone row', () => {
    const el = render();
    expect(el.querySelector('[data-card] [data-picture]')!.textContent).toBe('phone');
    expect(el.querySelector('[data-row] [data-picture]')!.textContent).toBe('table');
  });

  it('an error may have a title', () => {
    const box = render((h) =>
      h.error.set({ title: 'Não abriu', text: 'Nada foi perdido.' }),
    ).querySelector('[data-error]')!;
    expect(box.textContent).toContain('Não abriu');
    expect(box.textContent).toContain('Nada foi perdido.');
  });
});
