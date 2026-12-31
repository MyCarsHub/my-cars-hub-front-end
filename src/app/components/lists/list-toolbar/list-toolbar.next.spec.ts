import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { ListFilterSelect, ListPeriod, ListToolbar } from './list-toolbar';

@Component({
  imports: [ListToolbar, ListFilterSelect, ListPeriod],
  template: `
    <app-list-toolbar
      searchLabel="Buscar cobrança"
      [query]="query()"
      [search]="search()"
      [resultCount]="count()"
      [resultNoun]="['cobrança', 'cobranças']"
      [filtersActive]="kind() !== '' || query() !== ''"
      [filterCount]="own()"
      (queryChange)="query.set($event)"
      (clearFilters)="kind.set(''); cleared()"
      (filtersPressed)="pressed()"
    >
      @if (period()) {
        <button type="button" listPeriod data-period>Dezembro de 2026</button>
      }
      @if (selects()) {
        <select
          listFilterSelect
          data-kind
          aria-label="Tipo"
          (change)="kind.set($any($event.target).value)"
        >
          <option value="" [selected]="kind() === ''">Tipo: Todos</option>
          <option value="FINE" [selected]="kind() === 'FINE'">Tipo: Multa</option>
        </select>
      }
      @if (selects()) {
        <select listFilterSelect="sort" data-sort aria-label="Ordenar">
          <option>Ordenar: Vencimento</option>
          <option selected>Ordenar: Valor</option>
        </select>
      }
      @if (selects() && kind() === 'FINE') {
        <div listFiltersBelow data-below>De / Até</div>
      }
    </app-list-toolbar>
  `,
})
class Host {
  readonly query = signal('');
  readonly search = signal(true);
  readonly count = signal<number | null>(12);
  readonly own = signal<number | null>(null);
  readonly period = signal(false);
  readonly selects = signal(true);
  readonly kind = signal('');
  readonly cleared = vi.fn();
  readonly pressed = vi.fn();
}

describe('ListToolbar no visual novo', () => {
  function render(set: (host: Host) => void = () => undefined) {
    TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
    const fixture = TestBed.createComponent(Host);
    set(fixture.componentInstance);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const find = <E extends HTMLElement>(selector: string) => el.querySelector<E>(selector);
    return {
      fixture,
      el,
      find,
      host: fixture.componentInstance,
      button: () => find<HTMLButtonElement>('app-filter-button button')!,
    };
  }

  it('busca e filtros dividem uma linha; os selects ficam na folha do botão', () => {
    const { fixture, find, button } = render();
    const top = find('[data-list-top]')!;
    expect(top.className).not.toContain('flex-col');
    expect(top.querySelector('[data-list-search]')!.className).toContain('min-h-12');
    expect(top.querySelector('[data-list-search]')!.className).toContain('text-base');
    expect(top.contains(button())).toBe(true);
    expect(find('[data-kind]')).toBeNull();

    button().click();
    fixture.detectChanges();
    expect(find('app-filter-sheet [data-kind]')).not.toBeNull();
    expect(find('[data-filter-apply]')!.textContent!.trim()).toBe('Ver 12 cobranças');
  });

  it.each([
    [null, 'Ver resultado'],
    [0, 'Nenhum resultado'],
    [1, 'Ver 1 cobrança'],
  ])('com contagem %s o botão da folha diz "%s"', (count, label) => {
    const { fixture, find, button } = render((h) => h.count.set(count));
    button().click();
    fixture.detectChanges();
    expect(find('[data-filter-apply]')!.textContent!.trim()).toBe(label);
  });

  it('o botão conta os filtros ligados; a ordem não é filtro', () => {
    const { fixture, find, button } = render();
    expect(find('[data-filter-count]')).toBeNull();
    button().click();
    fixture.detectChanges();
    const kind = find<HTMLSelectElement>('[data-kind]')!;
    kind.value = 'FINE';
    kind.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(find('[data-filter-count]')!.textContent).toBe('1');
    expect(button().getAttribute('aria-label')).toBe('Abrir filtros, 1 ativo');
    // O campo que o select abre aparece na mesma folha.
    expect(find('app-filter-sheet [data-below]')).not.toBeNull();
  });

  it('limpar é um toque, fora da folha, e zera busca, filtros e contagem', () => {
    const { fixture, find, host } = render((h) => {
      h.kind.set('FINE');
      h.query.set('ana');
    });
    find<HTMLButtonElement>('[data-list-clear]')!.click();
    fixture.detectChanges();
    expect(host.cleared).toHaveBeenCalledOnce();
    expect(host.query()).toBe('');
    expect(find('[data-filter-count]')).toBeNull();
    expect(find('[data-list-clear]')).toBeNull();
  });

  it('a busca tem o seu próprio limpar, que devolve o foco ao campo', () => {
    const { fixture, find, host, el } = render((h) => h.query.set('ana'));
    document.body.appendChild(el);
    find<HTMLButtonElement>('[data-list-search-clear]')!.click();
    fixture.detectChanges();
    expect(host.query()).toBe('');
    expect(document.activeElement).toBe(find('[data-list-search]'));
    expect(find('[data-list-search-clear]')).toBeNull();
  });

  it('com período, a busca descansa em círculo no celular e toma o lugar dele ao abrir', () => {
    const { fixture, find } = render((h) => h.period.set(true));
    const field = find('app-list-search-field')!;
    const place = find('[data-period]')!.parentElement!;
    expect(find('[data-list-top]')!.firstElementChild).toBe(place);
    expect(find('[data-period]')!.className).toContain('min-h-12');
    expect(field.className).toMatch(/(^| )grow-0( |$)/);
    expect(place.className).not.toContain(' invisible');

    find('[data-list-search]')!.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(field.className).toMatch(/(^| )grow( |$)/);
    expect(place.className).toContain('invisible');
    expect(place.className).toContain('md:visible');
  });

  it('todo select é desenhado por nós: o nativo do iPhone ignora a altura do campo', () => {
    const { fixture, find, button } = render((h) => h.period.set(true));
    button().click();
    fixture.detectChanges();
    expect(find('[data-kind]')!.className).toContain('next:select-arrow');
    // O botão que abre um seletor próprio não ganha a seta de um campo nativo.
    expect(find('[data-period]')!.className).not.toContain('select-arrow');
  });

  it('sem período a busca nunca encolhe', () => {
    expect(render().find('app-list-search-field')!.className).toMatch(/(^| )grow( |$)/);
  });

  it('a página que tem a própria folha manda o número e recebe o toque', () => {
    const { fixture, find, host, button } = render((h) => {
      h.selects.set(false);
      h.own.set(3);
    });
    expect(find('[data-filter-count]')!.textContent).toBe('3');
    button().click();
    fixture.detectChanges();
    expect(host.pressed).toHaveBeenCalledOnce();
    expect(find('app-filter-sheet')).toBeNull();
  });

  it('sem busca, período ou filtro não sobra linha vazia no topo', () => {
    const { find } = render((h) => {
      h.search.set(false);
      h.selects.set(false);
    });
    expect(find('[data-list-top]')).toBeNull();
    expect(find('[data-list-results]')!.textContent!.trim()).toBe('12 cobranças');
  });
});

describe('ListToolbar hoje, com período', () => {
  it('o período entra na linha dos selects, antes deles', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.period.set(true);
    fixture.detectChanges();
    const selects = (fixture.nativeElement as HTMLElement).querySelector('[data-list-selects]')!;
    expect(selects.firstElementChild!.hasAttribute('data-period')).toBe(true);
    expect(selects.querySelector('[data-kind]')).not.toBeNull();
  });
});
