import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { VehicleFilterChip } from './vehicle-filter-chip';

@Component({
  imports: [VehicleFilterChip],
  template: `<app-vehicle-filter-chip [label]="label()" (removed)="removed = removed + 1" />`,
})
class Host {
  readonly label = signal('');
  removed = 0;
}

describe('VehicleFilterChip', () => {
  function render(label: string) {
    TestBed.configureTestingModule({ imports: [Host] });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.label.set(label);
    fixture.detectChanges();
    return fixture;
  }

  it('renders nothing while the label is empty', () => {
    const fixture = render('');
    expect(fixture.nativeElement.querySelector('[data-vehicle-filter-chip]')).toBeNull();
  });

  it('shows the vehicle and a named remove button that emits', () => {
    const fixture = render('ABC-1D23 · Fiat Argo');
    const chip = fixture.nativeElement.querySelector('[data-vehicle-filter-chip]') as HTMLElement;
    expect(chip.textContent).toContain('ABC-1D23 · Fiat Argo');

    const button = chip.querySelector('[data-vehicle-filter-clear]') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).toBe(
      'Remover filtro do veículo ABC-1D23 · Fiat Argo',
    );
    button.click();
    expect(fixture.componentInstance.removed).toBe(1);
  });
});
