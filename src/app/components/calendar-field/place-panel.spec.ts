import { afterEach, describe, expect, it, vi } from 'vitest';

import { keepPlaced, placePanel } from './place-panel';

const SCREEN = { innerWidth: 1440, innerHeight: 900 };

function place(field: { left: number; top: number; bottom: number }, height = 480) {
  const panel = document.createElement('div');
  Object.defineProperties(panel, {
    offsetWidth: { value: 360 },
    offsetHeight: { value: height },
  });
  const anchor = document.createElement('div');
  anchor.getBoundingClientRect = () => ({ ...field }) as DOMRect;
  placePanel(panel, anchor, SCREEN);
  return { left: panel.style.left, top: panel.style.top };
}

describe('keepPlaced', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('o mês de seis semanas cresce o painel e ele se ajeita; parar solta tudo', () => {
    let resized = (): void => undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(run: () => void) {
          resized = run;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    let height = 400;
    const panel = document.createElement('div');
    Object.defineProperties(panel, {
      offsetWidth: { value: 360 },
      offsetHeight: { get: () => height },
    });
    const field = document.createElement('div');
    field.getBoundingClientRect = () => ({ left: 100, top: 700, bottom: 780 }) as DOMRect;
    const stop = keepPlaced(panel, field, window);
    const bottom = () => parseFloat(panel.style.top) + height;
    expect(bottom()).toBe(692);
    height = 444;
    resized();
    expect(bottom()).toBe(692);
    stop();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});

describe('placePanel', () => {
  it('abre embaixo do campo quando cabe', () => {
    expect(place({ left: 100, top: 100, bottom: 180 })).toEqual({ left: '100px', top: '188px' });
  });

  it('abre em cima quando embaixo não cabe', () => {
    expect(place({ left: 100, top: 700, bottom: 780 })).toEqual({ left: '100px', top: '212px' });
  });

  it('nunca sai da tela, nem pelo lado nem por baixo', () => {
    expect(place({ left: 1300, top: 400, bottom: 480 })).toEqual({ left: '1072px', top: '412px' });
  });
});
