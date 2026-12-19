import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { PlateChip } from './plate-chip';

@Component({
  imports: [PlateChip],
  template: `<app-plate-chip [plate]="plate()" />`,
})
class Host {
  readonly plate = signal<string | null>('qwe1a23');
}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, chip: () => root.querySelector<HTMLElement>('app-status-chip')! };
}

describe('PlateChip', () => {
  it('Mercosul em maiúsculas com hífen depois das letras', () => {
    const { chip } = render();
    expect(chip().textContent?.trim()).toBe('QWE-1A23');
    expect(chip().getAttribute('aria-label')).toBe('Placa QWE-1A23');
    expect(chip().getAttribute('role')).toBe('img');
  });

  it('placa antiga no mesmo formato; a que já tem hífen não ganha outro', () => {
    const { fixture, chip } = render();
    fixture.componentInstance.plate.set('ABC1234');
    fixture.detectChanges();
    expect(chip().textContent?.trim()).toBe('ABC-1234');
    fixture.componentInstance.plate.set('abc-1234');
    fixture.detectChanges();
    expect(chip().textContent?.trim()).toBe('ABC-1234');
  });

  it('sem placa: traço e rótulo que diz isso', () => {
    const { fixture, chip } = render();
    fixture.componentInstance.plate.set(null);
    fixture.detectChanges();
    expect(chip().textContent?.trim()).toBe('—');
    expect(chip().getAttribute('aria-label')).toBe('Placa não informada');
  });

  it('placa só com espaços conta como sem placa; espaço nas pontas é ignorado', () => {
    const { fixture, chip } = render();
    fixture.componentInstance.plate.set('   ');
    fixture.detectChanges();
    expect(chip().textContent?.trim()).toBe('—');
    expect(chip().getAttribute('aria-label')).toBe('Placa não informada');
    fixture.componentInstance.plate.set(' qwe1a23 ');
    fixture.detectChanges();
    expect(chip().textContent?.trim()).toBe('QWE-1A23');
    expect(chip().getAttribute('aria-label')).toBe('Placa QWE-1A23');
  });

  it('tom neutro com tinta cheia, legível nos dois temas (tokens, sem hex)', () => {
    const { chip } = render();
    const cls = chip().className;
    expect(cls).toContain('bg-surface-sunken');
    expect(cls).toContain('dark:bg-surface-strong');
    expect(cls).toContain('text-fg');
    expect(cls).not.toMatch(/#[0-9a-f]{3,6}/i);
  });
});
