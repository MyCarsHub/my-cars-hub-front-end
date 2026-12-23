import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { Icon, IconSize } from './icon';
import { ICON_SET, type IconDrawing, type IconName } from './icon-set';

const NAMES = Object.keys(ICON_SET) as IconName[];

describe('Icon', () => {
  function render(name: IconName, inputs: { size?: IconSize; label?: string } = {}) {
    const fixture = TestBed.createComponent(Icon);
    fixture.componentRef.setInput('name', name);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    return { host, svg: host.querySelector('svg') as SVGElement };
  }

  it.each(NAMES)('draws %s: the solid tone last and the same colour, weaker, below it', (name) => {
    const [solid, soft]: IconDrawing = ICON_SET[name];
    const paths = [...render(name).svg.querySelectorAll('path')];

    expect(paths.map((p) => p.getAttribute('d'))).toEqual(soft ? [soft, solid] : [solid]);
    expect(paths.at(-1)?.hasAttribute('opacity')).toBe(false);
    if (soft) expect(Number(paths[0].getAttribute('opacity'))).toBeLessThan(0.5);
  });

  it('holds only filled paths inside the grid, and no drawing twice', () => {
    const seen = new Map<string, string>();
    for (const name of NAMES) {
      const drawing: IconDrawing = ICON_SET[name];
      for (const tone of drawing) expect(tone, name).toMatch(/^M[\d\sMmLlHhVvCcSsQqAaZz.,-]+$/);
      const key = drawing.join('|');
      expect(seen.get(key), `${name} repete outro desenho`).toBeUndefined();
      seen.set(key, name);
    }
  });

  it('takes its colour from the text around it', () => {
    expect(render('car').svg.getAttribute('fill')).toBe('currentColor');
    expect(render('car').svg.getAttribute('stroke')).toBeNull();
  });

  it('is 20 px unless asked for another size of the scale', () => {
    expect(render('car').svg.getAttribute('width')).toBe('20');
    const big = render('car', { size: 28 }).svg;
    expect([big.getAttribute('width'), big.getAttribute('height')]).toEqual(['28', '28']);
  });

  it('is decorative by default and an image with a name when it has a label', () => {
    const quiet = render('bell').host;
    expect(quiet.getAttribute('aria-hidden')).toBe('true');
    expect(quiet.hasAttribute('role')).toBe(false);
    expect(quiet.hasAttribute('aria-label')).toBe(false);

    const spoken = render('bell', { label: 'Aviso' }).host;
    expect(spoken.getAttribute('role')).toBe('img');
    expect(spoken.getAttribute('aria-label')).toBe('Aviso');
    expect(spoken.hasAttribute('aria-hidden')).toBe(false);
  });
});
