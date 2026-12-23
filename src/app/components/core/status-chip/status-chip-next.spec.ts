import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { VEHICLE_STATUS_META } from '../../../utils/status-maps';
import { componentCss } from '../component-css.testing';
import { PlateChip } from '../plate-chip/plate-chip';
import { StatusChip, StatusChipTone } from './status-chip';

function chip(inputs: Record<string, unknown>): HTMLElement {
  const fixture = TestBed.createComponent(StatusChip);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

@Component({
  imports: [StatusChip],
  template: `
    <div class="ui-next">
      <app-status-chip data-tone tone="blue">Agendada</app-status-chip>
      <app-status-chip data-map [colorClass]="blueStatus">Manutenção</app-status-chip>
      @for (tone of others; track tone) {
        <app-status-chip data-other [tone]="tone">Outra</app-status-chip>
      }
      <div class="theme-paper"><app-status-chip data-paper tone="blue">No papel</app-status-chip></div>
    </div>
    <app-status-chip data-look-off tone="blue">Hoje</app-status-chip>
  `,
})
class Chips {
  readonly blueStatus = Object.values(VEHICLE_STATUS_META).find((s) => s.chip.includes('bg-blue-'))!
    .chip;
  readonly others: readonly StatusChipTone[] = [
    'green',
    'orange',
    'amber',
    'neutral',
    'red',
    'white',
  ];
}

describe('StatusChip no visual novo', () => {
  const chips = (name: string): Element[] => {
    const fixture = TestBed.createComponent(Chips);
    fixture.detectChanges();
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(`[data-${name}]`));
  };

  it.each(['tone', 'map'])('o azul oficial vale para o chip azul que vem de: %s', (name) => {
    const [el] = chips(name);
    expect(componentCss(el)).toContain('var(--color-brand-blue-soft)');
    expect(componentCss(el)).toContain('var(--color-brand-blue-strong)');
    // Hoje: as mesmas classes de antes, intactas.
    expect(el.classList).toContain('bg-blue-100');
  });

  it('outra cor, o papel e o visual de hoje não ganham o azul oficial', () => {
    for (const name of ['other', 'paper', 'look-off']) {
      const found = chips(name);
      expect(found.length, name).toBeGreaterThan(0);
      for (const el of found) expect(componentCss(el), el.className).toBe('');
    }
  });

  it('o neutro tem fundo próprio nos dois temas', () => {
    expect(chip({ tone: 'neutral' }).classList).toContain('next:bg-chip-neutral');
  });
});

describe('PlateChip no visual novo', () => {
  it('a placa é texto: sem fundo, sem recuo, com o mesmo nome acessível', () => {
    const fixture = TestBed.createComponent(PlateChip);
    fixture.componentRef.setInput('plate', 'TST1B11');
    fixture.detectChanges();
    const el = (fixture.nativeElement as HTMLElement).querySelector('app-status-chip')!;
    expect(el.classList).toContain('next:bg-transparent');
    expect(el.classList).toContain('next:px-0');
    expect(el.getAttribute('aria-label')).toContain('Placa TST');
  });
});
