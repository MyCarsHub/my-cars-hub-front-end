import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { componentCss } from '../component-css.testing';
import { SpecStrip } from './spec-strip';

@Component({
  imports: [SpecStrip],
  template: `<div data-around><app-spec-strip [items]="items" /></div>`,
})
class Host {
  readonly items = [{ label: 'KM', value: '42.310', icon: 'M1 1h6' }];
}

describe('SpecStrip no visual novo', () => {
  const parts = ['dl', '[data-spec]', 'dt', 'dd', 'svg'];

  it('põe o ícone à esquerda do valor, e só sob a classe do visual novo', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const around = (fixture.nativeElement as HTMLElement).querySelector('[data-around]')!;
    const css = (part: string): string => componentCss(around.querySelector(part)!);

    for (const part of parts) expect(css(part), `${part}, visual de hoje`).toBe('');
    around.classList.add('ui-next');
    expect(css('[data-spec]')).toContain('grid-template-columns: auto minmax(min-content, 1fr)');
    for (const part of parts) expect(css(part), part).not.toBe('');
    around.querySelector('app-spec-strip')!.parentElement!.classList.add('theme-paper');
    for (const part of parts) expect(css(part), `${part}, no papel`).toBe('');
  });
});
