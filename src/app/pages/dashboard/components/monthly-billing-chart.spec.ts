import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { MonthlyBillingChart } from './monthly-billing-chart';

describe('MonthlyBillingChart, bars on a phone', () => {
  function render(months: number) {
    const fixture = TestBed.createComponent(MonthlyBillingChart);
    fixture.componentRef.setInput(
      'data',
      Array.from({ length: months }, (_, i) => ({
        month: `2026-${String(i + 1).padStart(2, '0')}`,
        amountCents: 1240000,
      })),
    );
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('writes the short value where the whole one does not fit, and the button says it whole', () => {
    const el = render(6);
    expect(el.firstElementChild!.className).toContain('@container');
    const bar = el.querySelector('button')!;
    const [full, short] = bar.querySelectorAll('span > span');
    expect(short.textContent).toBe('R$ 12,4k');
    expect([...short.classList]).toEqual(['@md:hidden']);
    expect([...full.classList].sort()).toEqual(['@md:inline', 'hidden']);
    expect(bar.getAttribute('aria-label')).toMatch(/jan\/26: R\$\s12\.400,00/);
  });

  it('a whole year keeps only the bars and "jan" until there is room', () => {
    const bar = render(12).querySelector('button')!;
    const [, short] = bar.querySelectorAll('span > span');
    expect([...short.classList].sort()).toEqual(['@4xl:hidden', '@lg:inline', 'hidden']);
  });
});
