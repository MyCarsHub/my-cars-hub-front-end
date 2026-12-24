import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { renderNext } from '../../../services/ui-next.testing';
import { RingLegendCard } from './ring-legend-card';
import { arcsOf } from './slice-ring';

const slices = [
  { label: 'Ativos', value: 9, color: 'var(--color-brand-blue)' },
  { label: 'Reservados', value: 3, color: 'var(--color-amber-400)' },
  { label: 'Cancelados', value: 0, color: 'var(--color-rose-400)' },
];

describe('arcsOf', () => {
  it('um arco por fatia com valor; sozinha, a fatia fecha o círculo', () => {
    expect(arcsOf(slices)).toHaveLength(2);
    expect(arcsOf([slices[0]])[0].dash).toMatch(/ 0$/);
    expect(arcsOf([])).toEqual([]);
  });
});

describe('RingLegendCard no visual novo', () => {
  it('anel com o total no meio e a legenda inteira, com o zero', () => {
    const el = renderNext(RingLegendCard, { title: 'Aluguéis por status', totalLabel: 'aluguéis', slices })
      .nativeElement as HTMLElement;
    const ring = el.querySelector('[data-ring]')!;
    expect(ring.getAttribute('aria-label')).toContain('Aluguéis por status');
    expect(ring.textContent).toContain('12');
    expect(el.querySelectorAll('[data-legend-row]')).toHaveLength(3);
  });

  it('dinheiro num cartão estreito: legenda embaixo do anel, com o %', () => {
    const el = renderNext(RingLegendCard, { title: 'Custos', valueFormat: 'brl-cents', slices: [{ ...slices[0], value: 86000 }] })
      .nativeElement as HTMLElement;
    expect(el.querySelector('[data-ring-body]')!.className).not.toContain('16.5rem');
    expect(el.querySelector('[data-legend-row]')!.textContent).toContain('100%');
  });

  it('barra: uma peça por fatia com valor, nome, % e valor', () => {
    const el = renderNext(RingLegendCard, { title: 'Custos', layout: 'bar', slices })
      .nativeElement as HTMLElement;
    expect(el.querySelectorAll('[data-split-bar] > i')).toHaveLength(2);
    expect(el.querySelector('[data-legend-row]')!.textContent).toContain('75%');
  });

  it('barra simples: marcas quadradas e sem porcentagem; as outras barras não mudam', () => {
    const make = (plain: boolean) =>
      renderNext(RingLegendCard, { title: 'Custos', layout: 'bar', plain, slices }).nativeElement as HTMLElement;
    const row = make(true).querySelector('[data-legend-row]')!;
    expect(row.textContent).not.toContain('%');
    expect(row.querySelector('i')!.className).not.toContain('rounded-full');
    TestBed.resetTestingModule();
    const usual = make(false).querySelector('[data-legend-row]')!;
    expect(usual.textContent).toContain('75%');
    expect(usual.querySelector('i')!.className).toContain('rounded-full');
  });
});
