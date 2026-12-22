import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { VEHICLE_STATUS_META } from '../../../utils/status-maps';
import { PlateChip } from '../plate-chip/plate-chip';
import { StatusChip } from './status-chip';

function chip(inputs: Record<string, unknown>): HTMLElement {
  const fixture = TestBed.createComponent(StatusChip);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('StatusChip no visual novo', () => {
  it('o azul oficial vale para o tom e para a classe pronta de status-maps', () => {
    const blueStatus = Object.values(VEHICLE_STATUS_META).find((s) => s.chip.includes('bg-blue-'))!;
    for (const inputs of [{ tone: 'blue' }, { colorClass: blueStatus.chip }]) {
      const el = chip(inputs);
      expect(el.classList).toContain('next:bg-brand-blue-soft');
      expect(el.classList).toContain('next:text-brand-blue-strong');
      // Hoje: as mesmas classes de antes, intactas.
      expect(el.classList).toContain('bg-blue-100');
    }
  });

  it('as outras cores não ganham azul', () => {
    for (const tone of ['green', 'orange', 'amber', 'neutral', 'red', 'white']) {
      expect(chip({ tone }).className, tone).not.toContain('brand-blue');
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
