import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { SPEC_STRIP_EMPTY, SpecStrip, SpecStripItem } from './spec-strip';

@Component({
  imports: [SpecStrip],
  template: `<app-spec-strip [items]="items()" ariaLabel="Dados do carro" />`,
})
class Host {
  readonly items = signal<readonly SpecStripItem[]>([
    { label: 'Hodômetro', value: '48.210 km', icon: 'M12 12m-9 0' },
    { label: 'Combustível', value: 'Flex' },
    { label: 'Câmbio', value: null },
    { label: 'FIPE', value: '   ' },
  ]);
}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root, cells: () => [...root.querySelectorAll<HTMLElement>('[data-spec]')] };
}

describe('SpecStrip', () => {
  it('mostra um par por item, com dt antes de dd no DOM', () => {
    const { root, cells } = render();
    expect(root.querySelector('dl')?.getAttribute('aria-label')).toBe('Dados do carro');
    expect(cells()).toHaveLength(4);
    const first = cells()[0];
    expect(first.children[0].tagName).toBe('DT');
    expect(first.children[1].tagName).toBe('DD');
    expect(first.querySelector('dt')?.textContent?.trim()).toBe('Hodômetro');
    expect(first.querySelector('dd')?.textContent?.trim()).toBe('48.210 km');
  });

  it('dado vazio (null ou só espaço) vira traço, com nome para o leitor de tela', () => {
    const { cells } = render();
    const values = cells().map((c) => c.querySelector('dd')!);
    expect(values.map((dd) => dd.textContent?.trim())).toEqual([
      '48.210 km',
      'Flex',
      SPEC_STRIP_EMPTY,
      SPEC_STRIP_EMPTY,
    ]);
    expect(values[2].getAttribute('aria-label')).toBe('Não informado');
    expect(values[0].getAttribute('aria-label')).toBeNull();
    expect(values[2].className).toContain('text-fg-subtle');
  });

  it('zero é um valor, não um dado vazio', () => {
    const { fixture, cells } = render();
    fixture.componentInstance.items.set([{ label: 'Hodômetro', value: 0 }]);
    fixture.detectChanges();
    expect(cells()[0].querySelector('dd')?.textContent?.trim()).toBe('0');
  });

  it('ícone só quando o item traz um, e decorativo', () => {
    const { cells } = render();
    expect(cells()[0].querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(cells()[0].querySelector('path')?.getAttribute('d')).toBe('M12 12m-9 0');
    expect(cells()[1].querySelector('svg')).toBeNull();
  });

  it('estreita vira duas colunas e larga quatro, medidas no próprio componente', () => {
    const { root } = render();
    expect(root.querySelector('app-spec-strip')?.className).toContain('@container');
    const grid = root.querySelector('dl')?.className ?? '';
    expect(grid).toContain('grid-cols-2');
    expect(grid).toContain('@min-[24rem]:grid-cols-4');
  });

  it('o valor nunca é cortado com reticências: quebra a linha (FIPE inteira em 360px)', () => {
    const { fixture, cells } = render();
    fixture.componentInstance.items.set([{ label: 'FIPE', value: 'R$ 171.400,00' }]);
    fixture.detectChanges();
    const dd = cells()[0].querySelector('dd')!;
    expect(dd.textContent?.trim()).toBe('R$ 171.400,00');
    expect(dd.className).not.toContain('truncate');
    expect(dd.className).not.toContain('text-ellipsis');
    expect(dd.className).toContain('[overflow-wrap:anywhere]');
  });
});
