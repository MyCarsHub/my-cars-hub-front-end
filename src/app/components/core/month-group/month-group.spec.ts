import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { ListRow } from '../list-group/list-group';
import { MonthGroup, groupByMonth } from './month-group';

interface Fine {
  readonly id: string;
  readonly date: string | null;
}

@Component({
  imports: [MonthGroup, ListRow],
  template: `
    @for (g of groups(); track g.month) {
      <app-month-group [month]="g.month" [note]="note()">
        @for (f of g.items; track f.id) {
          <div appListRow data-row>{{ f.id }}</div>
        }
      </app-month-group>
    }
  `,
})
class Host {
  readonly fines = signal<readonly Fine[]>([
    { id: 'a', date: '2026-11-03' },
    { id: 'b', date: '2026-12-01T00:30:00-03:00' },
    { id: 'c', date: null },
    { id: 'd', date: '2026-12-18' },
  ]);
  readonly note = signal<string | null>('R$ 423,63');
  readonly groups = () => groupByMonth(this.fines(), (f) => f.date);
}

describe('groupByMonth', () => {
  it('do mês mais novo ao mais antigo, ordem de chegada dentro do mês, sem data por último', () => {
    const groups = groupByMonth(new Host().fines(), (f) => f.date);
    expect(groups.map((g) => g.month)).toEqual(['2026-12', '2026-11', null]);
    expect(groups.map((g) => g.items.map((f) => f.id))).toEqual([['b', 'd'], ['a'], ['c']]);
  });

  it('lê o mês do texto, sem fuso: dia 1º às 00:30 continua no mesmo mês', () => {
    const [first] = groupByMonth([{ d: '2026-12-01T00:30:00-03:00' }], (x) => x.d);
    expect(first.month).toBe('2026-12');
  });

  it('data inválida conta como sem data; lista vazia dá zero grupos', () => {
    expect(groupByMonth([{ d: 'ontem' }], (x) => x.d)[0].month).toBeNull();
    expect(groupByMonth([], () => null)).toEqual([]);
  });
});

describe('MonthGroup', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  it('título com o nome do mês e o ano; o que não tem data diz isso', () => {
    const { root } = render();
    const titles = [...root.querySelectorAll('h2')].map((h) => h.textContent?.trim());
    expect(titles).toEqual(['Dezembro de 2026', 'Novembro de 2026', 'Sem data']);
  });

  it('linhas projetadas no cartão do mês certo', () => {
    const { root } = render();
    const perGroup = [...root.querySelectorAll('app-month-group')].map((g) =>
      [...g.querySelectorAll('[data-row]')].map((r) => r.textContent?.trim()),
    );
    expect(perGroup).toEqual([['b', 'd'], ['a'], ['c']]);
  });

  it('resumo à direita só quando existe', () => {
    const { fixture, root } = render();
    expect(root.querySelectorAll('[data-note]')).toHaveLength(3);
    expect(root.querySelector('[data-note]')?.textContent?.trim()).toBe('R$ 423,63');
    fixture.componentInstance.note.set(null);
    fixture.detectChanges();
    expect(root.querySelectorAll('[data-note]')).toHaveLength(0);
  });

  it('cada mês é um grupo nomeado pelo próprio h2 (aria-labelledby), sem repetir o texto', () => {
    const { root } = render();
    const groups = [...root.querySelectorAll('app-list-group')];
    const ids = groups.map((g) => g.getAttribute('aria-labelledby'));
    expect(new Set(ids).size).toBe(3);
    groups.forEach((group, i) => {
      expect(group.getAttribute('role')).toBe('group');
      expect(group.getAttribute('aria-label')).toBeNull();
      expect(group.querySelector('h2')?.id).toBe(ids[i]);
    });
    expect(root.querySelector(`#${ids[0]}`)?.textContent?.trim()).toBe('Dezembro de 2026');
  });

  it('flat aceita o atributo puro, como no app-list-group', () => {
    @Component({
      imports: [MonthGroup],
      template: `<app-month-group month="2026-12" flat />`,
    })
    class FlatHost {}
    const fixture = TestBed.createComponent(FlatHost);
    fixture.detectChanges();
    const card = (fixture.nativeElement as HTMLElement).querySelector('app-list-group > div:last-child')!;
    expect(card.className).not.toContain('shadow-');
  });
});
