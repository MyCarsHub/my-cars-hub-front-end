import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { UiNext } from '../../../../services/ui-next.service';
import { RentalKpiCards } from './rental-kpi-cards';

describe('RentalKpiCards in the new look', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: UiNext, useValue: { on: () => true } }],
    });
  });

  function remainingText(remainingCents: number): string {
    const fixture = TestBed.createComponent(RentalKpiCards);
    const inputs = {
      paidCents: 600_000,
      remainingCents,
      paidCount: 10,
      totalCount: 14,
      progressPct: 71,
    };
    for (const [name, value] of Object.entries({ ...inputs, frequency: 'WEEKLY' })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return root.querySelector('[data-testid="kpi-remaining"]')?.textContent ?? '';
  }

  it('says how many periods are still to be received', () => {
    expect(remainingText(240_000)).toContain('4 semanas');
  });

  it('does not count canceled periods when nothing is left to receive', () => {
    expect(remainingText(0)).toContain('Nada em aberto');
    expect(remainingText(0)).not.toContain('semanas');
  });
});
