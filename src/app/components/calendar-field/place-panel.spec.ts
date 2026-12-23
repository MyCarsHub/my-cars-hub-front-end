import { describe, expect, it } from 'vitest';

import { placePanel } from './place-panel';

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
