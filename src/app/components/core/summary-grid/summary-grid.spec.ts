import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { SummaryGrid, SummaryLayout } from './summary-grid';

@Component({
  imports: [SummaryGrid],
  template: `
    <section app-summary-grid class="mb-6" aria-label="Resumo" data-grid [layout]="layout()">
      <div>1</div>
      <div>2</div>
    </section>
  `,
})
class Host {
  readonly layout = signal<SummaryLayout>('4');
}

describe('SummaryGrid', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const grid = (fixture.nativeElement as HTMLElement).querySelector('section')!;
    return { fixture, grid };
  }

  it('dois por linha no celular, quatro a partir do tablet, cartões da mesma altura', () => {
    const { grid } = render();
    for (const name of ['grid', 'grid-cols-2', 'md:grid-cols-4', 'gap-3', 'next:auto-rows-fr']) {
      expect(grid.classList).toContain(name);
    }
  });

  it('os cartões são filhos diretos e a página mantém o nome acessível, a margem e os data-*', () => {
    const { grid } = render();
    expect(grid.children).toHaveLength(2);
    expect(grid.getAttribute('aria-label')).toBe('Resumo');
    expect(grid.classList).toContain('mb-6');
    expect(grid.hasAttribute('data-grid')).toBe(true);
  });

  it('cada grade de hoje tem a sua entrada; as de seis ficam três por linha no visual novo', () => {
    const { fixture, grid } = render();
    fixture.componentInstance.layout.set('4-lg');
    fixture.detectChanges();
    expect(grid.classList).toContain('lg:grid-cols-4');
    expect(grid.classList).not.toContain('md:grid-cols-4');
    fixture.componentInstance.layout.set('6');
    fixture.detectChanges();
    expect(grid.classList).toContain('xl:grid-cols-6');
    expect(grid.classList).toContain('next:xl:grid-cols-3');
  });
});
