import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../../../services/ui-next.testing';
import { pagerRange } from './data-list-pager';
import { DataList, DataListActions, DataListLeading, type DataListColumn, type DataListMenuHeader } from './data-list';

interface Row {
  id: string;
  plate: string;
  driver: string;
  status: string;
  cents: number;
}

const ROWS: Row[] = [
  { id: '1', plate: 'TST-2C12', driver: 'Ana Modelo', status: 'Atrasada', cents: 60000 },
  { id: '2', plate: 'TST-0K20', driver: 'Beto Exemplo', status: 'Paga', cents: 123456 },
];

const COLUMNS: DataListColumn<Row>[] = [
  { key: 'plate', header: 'Placa', value: (r) => r.plate, primary: true },
  { key: 'driver', header: 'Motorista', value: (r) => r.driver, card: 'line' },
  {
    key: 'status',
    header: 'Situação',
    kind: 'status',
    value: (r) => r.status,
    tone: () => 'green',
  },
  {
    key: 'cents',
    header: 'Valor',
    kind: 'money-cents',
    value: (r) => r.cents,
    end: true,
    card: 'end',
  },
  { key: 'id', header: 'Código', value: (r) => r.id },
];

@Component({
  imports: [DataList, DataListActions, DataListLeading],
  template: `
    <app-data-list
      [columns]="columns"
      [rows]="rows()"
      [loading]="loading()"
      [error]="error()"
      [filtered]="filtered()"
      [hasActions]="can()"
      [menuHeader]="header()"
      [selectedId]="open()"
      [chevron]="arrow()"
      emptyText="Nenhuma cobrança."
      [page]="0"
      [totalPages]="3"
      (retry)="retry()"
      (clearFilters)="clear()"
    >
      <ng-template dataListLeading let-row
        ><i data-picture>{{ $any(row).plate }}</i></ng-template
      >
      <ng-template dataListActions><button role="menuitem">Editar</button></ng-template>
      <a dataListEmptyAction data-cta href="#">Criar cobrança</a>
    </app-data-list>
  `,
})
class Host {
  readonly columns = COLUMNS;
  readonly rows = signal<Row[]>(ROWS);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly filtered = signal(false);
  readonly can = signal<((row: Row) => boolean) | null>(null);
  readonly open = signal<number | null>(null);
  readonly arrow = signal(false);
  readonly header = signal<((row: Row) => DataListMenuHeader) | null>(null);
  readonly retry = vi.fn();
  readonly clear = vi.fn();
}

function render(on: boolean, set: (host: Host) => void = () => undefined) {
  if (on) TestBed.configureTestingModule({ providers: [provideUiNextOn()] });
  const fixture = TestBed.createComponent(Host);
  set(fixture.componentInstance);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, host: fixture.componentInstance };
}

describe('rodapé do visual novo', () => {
  it.each([
    [0, 5, 87, 20, '1 a 20 de 87 multas'],
    [4, 5, 87, 7, '81 a 87 de 87 multas'],
    [1, 2, 21, 1, '21 a 21 de 21 multas'],
    [0, 5, null, 20, 'Página 1 de 5'],
  ])('página %s de %s, total %s, %s linhas', (page, pages, total, shown, text) => {
    expect(pagerRange(page, pages, total, shown, ['multa', 'multas'])).toBe(text);
  });
});

describe('DataList no visual novo', () => {
  it('a linha do celular é foto, título com o valor ao lado, linha corrida e o resto com rótulo', () => {
    const card = render(true).el.querySelector<HTMLElement>('[data-card]')!;
    expect(card.querySelector('[data-picture]')!.textContent).toBe('TST-2C12');
    expect(card.querySelector('[data-card-end]')!.textContent).toContain('600,00');
    const line = card.querySelector('[data-card-line]')!;
    expect(line.textContent).toContain('Ana Modelo');
    // A situação com cor já se explica: vai na linha corrida sem ninguém pedir.
    expect(line.querySelector('app-status-chip')!.textContent).toContain('Atrasada');
    expect([...card.querySelectorAll('dt')].map((d) => d.textContent)).toEqual(['Código']);
    expect(card.querySelector('app-actions-menu')).not.toBeNull();
  });

  it('o canto do menu só existe na linha que tem menu: sem ele o texto não vaza a margem', () => {
    const { el } = render(true, (h) => h.can.set((row) => row.id === ROWS[0].id));
    const cards = [...el.querySelectorAll('[data-card]')];
    expect(cards.map((c) => c.querySelector('[data-card-menu]') !== null)).toEqual([true, false]);
  });

  it('o menu da linha diz de quem é: o título dela, ou o que a tela mandar (com foto)', () => {
    const { el, host, fixture } = render(true);
    const open = () => {
      el.querySelector<HTMLElement>('[data-card] app-actions-menu button')!.click();
      fixture.detectChanges();
      return document.querySelector<HTMLElement>('app-actions-menu [role="dialog"]')!;
    };
    expect(open().textContent).toContain('TST-2C12');
    document.querySelector<HTMLElement>('[role="menuitem"]')!.click();
    fixture.detectChanges();

    host.header.set((r) => ({ heading: `Carro ${r.plate}`, subtitle: r.driver, photo: '/carro.webp' }));
    fixture.detectChanges();
    const sheet = open();
    expect(sheet.textContent).toContain('Carro TST-2C12');
    expect(sheet.textContent).toContain('Ana Modelo');
    const photo = sheet.querySelector<HTMLImageElement>('img[src="/carro.webp"]')!;
    photo.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(sheet.querySelector('img')).toBeNull();
  });

  it('nenhum contêiner de medida em volta do menu, que é fixo na tela', () => {
    const { el } = render(true);
    expect(el.querySelector('app-actions-menu')!.closest('[class*="@container"]')).toBeNull();
    expect(el.querySelector('[data-cards]')!.className).toContain('auto-fill');
  });

  it('nenhuma caixa por registro e nenhuma linha; a tabela é um cartão só', () => {
    const { el } = render(true);
    for (const box of Array.from(el.querySelectorAll('[data-card], [data-row] td'))) {
      expect(box.className).not.toMatch(/bg-surface|border|divide|rounded/);
    }
    const table = el.querySelector('[data-table-wrap]')!;
    expect([...table.classList]).toEqual(expect.arrayContaining(['rounded-3xl', 'bg-surface']));
    const pictures = [...el.querySelectorAll('[data-table] [data-picture]')];
    expect(pictures).toHaveLength(2);
    expect(pictures.every((p) => p.parentElement!.classList.contains('shrink-0'))).toBe(true);
  });

  it('o registro aberto ao lado fica marcado na tabela, e só ele', () => {
    const { el } = render(true, (h) => h.open.set(0));
    const current = [...el.querySelectorAll('[data-row][aria-current="true"]')];
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain('TST-2C12');
  });

  it('no visual de hoje nada fica marcado', () => {
    const { el } = render(false, (h) => h.open.set(0));
    expect(el.querySelector('[data-row][aria-current]')).toBeNull();
  });

  it.each([
    [false, 0],
    [true, 2],
  ])('linha sem menu termina em seta só quando a página pede (%s)', (asked, arrows) => {
    const { el } = render(true, (h) => {
      h.can.set(() => false);
      h.arrow.set(asked);
    });
    expect(el.querySelectorAll('[data-row] td:last-child app-icon')).toHaveLength(arrows);
  });

  it('carregando tem a forma da linha', () => {
    const { el } = render(true, (h) => h.loading.set(true));
    expect(el.querySelector('[data-loading]')!.getAttribute('role')).toBe('status');
    expect(el.querySelectorAll('[data-loading] .rounded-full.size-12')).toHaveLength(4);
    expect(el.querySelector('[aria-busy="true"]')).not.toBeNull();
  });
});

describe.each([
  ['hoje', false],
  ['visual novo', true],
] as const)('DataList, estados sem linhas (%s)', (_, on) => {
  const nothing = (el: HTMLElement) => {
    expect(el.querySelector('[data-table]')).toBeNull();
    expect(el.querySelector('[data-pager]')).toBeNull();
  };

  it('vazio: o texto e a ação da página', () => {
    const { el } = render(on, (h) => h.rows.set([]));
    expect(el.querySelector('[data-empty-text]')!.textContent).toBe('Nenhuma cobrança.');
    expect(el.querySelector('[data-empty] [data-cta]')).not.toBeNull();
    expect(el.querySelector('[data-list-way-out]')).toBeNull();
    nothing(el);
  });

  it('nada com o filtro: diz isso e limpa em um toque, sem oferecer criar', () => {
    const { el, host } = render(on, (h) => {
      h.rows.set([]);
      h.filtered.set(true);
    });
    expect(el.querySelector('[data-empty]')!.getAttribute('role')).toBe('status');
    expect(el.querySelector('[data-empty-text]')!.textContent).toBe(
      'Nada encontrado com esses filtros.',
    );
    expect(el.querySelector('[data-cta]')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-list-way-out]')!.click();
    expect(host.clear).toHaveBeenCalledOnce();
    nothing(el);
  });

  it('erro: avisa, tenta de novo, e nunca parece lista vazia nem mostra linhas velhas', () => {
    const { el, host } = render(on, (h) => h.error.set('Não deu para carregar.'));
    const box = el.querySelector('[data-error]')!;
    expect(box.getAttribute('role')).toBe('alert');
    expect(box.textContent).toContain('Não deu para carregar.');
    expect(el.querySelector('[data-empty]')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-list-way-out]')!.click();
    expect(host.retry).toHaveBeenCalledOnce();
    expect(host.clear).not.toHaveBeenCalled();
    nothing(el);
  });

  it('tentando de novo volta o carregando, não o erro', () => {
    const { el } = render(on, (h) => {
      h.error.set('Falhou.');
      h.loading.set(true);
    });
    expect(el.querySelector('[data-loading]')).not.toBeNull();
    expect(el.querySelector('[data-error]')).toBeNull();
  });
});
