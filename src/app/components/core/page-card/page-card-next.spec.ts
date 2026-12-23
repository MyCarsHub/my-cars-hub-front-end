import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { PageCard } from './page-card';

@Component({
  imports: [PageCard],
  template: `
    <app-page-card title="Prévia">
      <div class="theme-paper bg-surface p-4 sm:p-6" data-paper>
        <div class="p-4" data-inside-paper>Folha</div>
      </div>
      <div class="p-4 sm:p-6" data-body>Corpo</div>
      <div class="p-3" data-tight>Corpo justo</div>
    </app-page-card>
  `,
})
class Host {}

/** `next:max-sm:[&>.p-4:not(.x)]:px-card` → `:scope>.p-4:not(.x)`. */
function childSelectors(wrapper: Element): Map<string, string> {
  const found = new Map<string, string>();
  for (const name of Array.from(wrapper.classList)) {
    const parts = /^next:.*?\[&(>.+)\]:([\w-]+)$/.exec(name);
    if (parts) found.set(parts[2], `:scope${parts[1]}`);
  }
  return found;
}

describe('PageCard no visual novo', () => {
  it('ajusta o recuo do corpo comum e não encosta na folha de papel', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const wrapper = root.querySelector('[data-body]')!.parentElement!;
    const reached = Array.from(childSelectors(wrapper), ([utility, selector]) => [
      utility,
      Array.from(wrapper.querySelectorAll<HTMLElement>(selector), (el) => Object.keys(el.dataset)[0]),
    ]);
    expect(Object.fromEntries(reached)).toEqual({
      'px-card': ['body'],
      'pb-card': ['body'],
      'pt-0': ['body', 'tight'],
    });
  });
});
