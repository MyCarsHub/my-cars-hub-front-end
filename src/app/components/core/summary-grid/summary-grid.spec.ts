import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { KpiCard } from '../../kpi-card/kpi-card';
import { componentCss } from '../component-css.testing';
import { SummaryGrid, SummaryLayout } from './summary-grid';

@Component({
  imports: [KpiCard, SummaryGrid],
  template: `
    <div class="ui-next">
      <section app-summary-grid class="mb-6" aria-label="Resumo" data-grid [layout]="layout()">
        <div app-kpi-card label="Faturado" value="1"></div>
        <div app-kpi-card label="Recebido" value="2"></div>
        @if (note()) {
          <p class="col-span-full">Uma linha que não é cartão</p>
        }
      </section>
    </div>
  `,
})
class Host {
  readonly layout = signal<SummaryLayout>('4');
  readonly note = signal(false);
}

describe('SummaryGrid', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const grid = (fixture.nativeElement as HTMLElement).querySelector('section')!;
    return { fixture, grid };
  }

  it('dois por linha no celular, quatro a partir do tablet', () => {
    const { grid } = render();
    for (const name of ['grid', 'grid-cols-2', 'md:grid-cols-4', 'gap-3']) {
      expect(grid.classList).toContain(name);
    }
  });

  it('nivela os cartões, e larga de nivelar quando entra algo que não é cartão', () => {
    const { fixture, grid } = render();
    expect(componentCss(grid)).toContain('grid-auto-rows: 1fr');
    fixture.componentInstance.note.set(true);
    fixture.detectChanges();
    expect(componentCss(grid)).not.toContain('grid-auto-rows');
    expect(grid.className).not.toContain('auto-rows');
  });

  it('os cartões são filhos diretos e a página mantém o nome acessível, a margem e os data-*', () => {
    const { grid } = render();
    expect(grid.children).toHaveLength(2);
    expect(grid.getAttribute('aria-label')).toBe('Resumo');
    expect(grid.classList).toContain('mb-6');
    expect(grid.hasAttribute('data-grid')).toBe(true);
  });

  it('seis: as colunas de hoje, e no visual novo três por linha enquanto a tela é estreita', () => {
    const { fixture, grid } = render();
    fixture.componentInstance.layout.set('6');
    fixture.detectChanges();
    const own = Array.from(grid.classList).filter((name) => name.includes('grid-cols'));
    expect(own.filter((name) => !name.startsWith('next:'))).toEqual([
      'grid-cols-2',
      'md:grid-cols-3',
      'xl:grid-cols-6',
    ]);
    expect(own.filter((name) => name.startsWith('next:'))).toEqual([
      expect.stringMatching(/^next:xl:max-\[\d+px\]:grid-cols-3$/),
    ]);
  });
});
