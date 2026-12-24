import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { OnboardingPathBar } from './onboarding-path-bar';

/** The onboarding bar: 4 segments for the company path, N for "Adicionar locadora". */
describe('OnboardingPathBar (variant onboarding)', () => {
  function render(step: number, segmentCount?: number): HTMLElement {
    const fixture = TestBed.createComponent(OnboardingPathBar);
    fixture.componentRef.setInput('variant', 'onboarding');
    fixture.componentRef.setInput('step', step);
    fixture.componentRef.setInput('leading', 'Dados da locadora');
    fixture.componentRef.setInput('trailing', `Passo ${step} de ${segmentCount ?? 4}`);
    fixture.componentRef.setInput('label', 'x');
    fixture.componentRef.setInput('valueText', 'x');
    if (segmentCount !== undefined) fixture.componentRef.setInput('segmentCount', segmentCount);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const bar = (el: HTMLElement) => el.querySelector('[role="progressbar"]') as HTMLElement;

  it('keeps 4 segments by default (the normal onboarding is unchanged)', () => {
    const el = render(2);
    expect(bar(el).children).toHaveLength(4);
    expect(bar(el).getAttribute('aria-valuemax')).toBe('4');
  });

  it('draws 5 segments when asked, filled up to the current step', () => {
    const el = render(2, 5);
    const segments = Array.from(bar(el).children);
    expect(segments).toHaveLength(5);
    expect(bar(el).getAttribute('aria-valuemax')).toBe('5');
    expect(segments.filter((s) => s.className.includes('bg-primary-500'))).toHaveLength(2);
  });
});

describe('OnboardingPathBar (variant card)', () => {
  /* jsdom keeps the rules but does not resolve the cascade of `:host`, so this pins the rule itself. */
  it('the card never writes the segment colour: it would beat the done and current ones', () => {
    TestBed.createComponent(OnboardingPathBar);
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n');
    const card = css.match(/[^}]*ob-bar--card[^{]*\bi\b[^{]*\{[^}]*\}/g) ?? [];
    // Another spec of the same worker may have left copies of this very rule in the document.
    expect(card.length).toBeGreaterThan(0);
    for (const rule of card) expect(rule).not.toContain('background');
  });
});
