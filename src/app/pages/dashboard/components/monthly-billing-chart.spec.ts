import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MonthlyBillingChart } from './monthly-billing-chart';

/** Width of a character in these tests; the columns get theirs from `column`. */
const CHAR = 5;

describe('MonthlyBillingChart, bars', () => {
  afterEach(() => vi.restoreAllMocks());

  /** jsdom draws nothing: a text is as wide as its characters, a column as wide as asked. */
  function render(amounts: readonly number[], column: number) {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const width = this.tagName === 'BUTTON' ? column : (this.textContent ?? '').trim().length * CHAR;
      return { width } as DOMRect;
    });
    const fixture = TestBed.createComponent(MonthlyBillingChart);
    fixture.componentRef.setInput(
      'data',
      amounts.map((amountCents, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, amountCents })),
    );
    fixture.detectChanges();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const flat = (e: Element) => e.textContent!.replace(/\s/g, ' ').trim();
    return {
      fixture,
      bars: [...el.querySelectorAll('button')],
      values: () => [...el.querySelectorAll('[data-bar-value]')].map(flat),
      months: () => [...el.querySelectorAll('[data-bar-month]')].map(flat),
      tip: () => el.querySelector('app-chart-tooltip'),
      flat,
    };
  }
  const year = Array.from({ length: 12 }, () => 12_400_000);

  it('writes the whole value where every one fits', () => {
    // "R$ 124.000,00" = 13 characters.
    expect(render([12_400_000, 1_000_000], 65).values()).toEqual(['R$ 124.000,00', 'R$ 10.000,00']);
  });

  it('writes the short value only on the bar where it fits whole: none is ever cut', () => {
    // "R$ 124,0k" = 9 characters, "R$ 10,0k" = 8.
    expect(render([12_400_000, 1_000_000], 45).values()).toEqual(['R$ 124,0k', 'R$ 10,0k']);
    const narrow = render([12_400_000, 1_000_000], 44);
    expect(narrow.values()).toEqual(['', 'R$ 10,0k']);
    expect(narrow.bars[0].querySelector('.truncate')).toBeNull();
  });

  it('writes the year of the month only when it fits', () => {
    expect(render(year, 30).months()[0]).toBe('jan/26');
    expect(render(year, 29).months()[0]).toBe('jan');
  });

  it('a touch or the focus on a bar tells its month and its whole value; leaving or Esc closes', () => {
    const { bars, values, tip, flat, fixture } = render(year, 20);
    expect(values().join('')).toBe('');
    expect(tip()).toBeNull();
    bars[2].click();
    fixture.detectChanges();
    expect(flat(tip()!)).toMatch(/mar\/26 ?R\$ 124\.000,00/);
    bars[3].dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(flat(tip()!)).toContain('abr/26');
    bars[3].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(tip()).toBeNull();
    bars[3].dispatchEvent(new Event('focus'));
    bars[3].dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(tip()).toBeNull();
  });

  it('a screen reader finds a button for each month, with the whole value in its name', () => {
    const { bars } = render(year, 20);
    expect(bars).toHaveLength(12);
    expect(bars[0].getAttribute('role')).toBeNull();
    expect(bars[0].getAttribute('aria-label')).toMatch(/^jan\/26: R\$\s124\.000,00$/);
  });
});
