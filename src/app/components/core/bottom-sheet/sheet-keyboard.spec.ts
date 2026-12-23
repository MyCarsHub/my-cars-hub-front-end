import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { followKeyboard } from './sheet-keyboard';

describe('followKeyboard', () => {
  const visible = Object.assign(new EventTarget(), { height: 0, offsetTop: 0, scale: 1 });
  let layer: HTMLElement;
  let stop: () => void;

  const viewport = (height: number, scale = 1): void => {
    Object.assign(visible, { height, scale });
    visible.dispatchEvent(new Event('resize'));
  };
  const read = (name: string): string => layer.style.getPropertyValue(name);

  beforeEach(() => {
    vi.stubGlobal('visualViewport', visible);
    vi.stubGlobal('innerHeight', 844);
    Object.assign(visible, { height: 844, scale: 1 });
    layer = document.createElement('div');
    stop = followKeyboard(layer);
  });

  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
  });

  it('com o teclado, diz quanto ele cobre e quanto sobrou; sem ele, nada', () => {
    expect(read('--sheet-keyboard')).toBe('');
    viewport(508);
    expect(read('--sheet-keyboard')).toBe('336px');
    expect(read('--sheet-view')).toBe('508px');
    viewport(844);
    expect(read('--sheet-keyboard')).toBe('');
  });

  it('a barra do navegador e a página ampliada não são teclado', () => {
    viewport(800);
    expect(read('--sheet-keyboard')).toBe('');
    viewport(400, 2);
    expect(read('--sheet-keyboard')).toBe('');
  });

  it('desligado, para de acompanhar', () => {
    stop();
    viewport(508);
    expect(read('--sheet-keyboard')).toBe('');
  });
});
