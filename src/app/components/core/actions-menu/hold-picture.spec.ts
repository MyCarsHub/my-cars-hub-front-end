import { afterEach, describe, expect, it, vi } from 'vitest';

import { holdPicture } from './hold-picture';

function picture(loaded: boolean): HTMLElement {
  const frame = document.createElement('div');
  const img = document.createElement('img');
  Object.defineProperties(img, {
    complete: { value: loaded },
    naturalWidth: { value: loaded ? 168 : 0 },
    naturalHeight: { value: loaded ? 126 : 0 },
  });
  frame.append(img);
  return frame;
}

describe('holdPicture', () => {
  const drawImage = vi.fn();
  const canvas = () =>
    vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ drawImage } as unknown as never);

  afterEach(() => {
    vi.restoreAllMocks();
    drawImage.mockReset();
  });

  it.each(['load', 'error'])('shows the picture of the row until the big one has its %s', (end) => {
    canvas();
    const big = picture(false);
    holdPicture(picture(true), big);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(big.querySelector('canvas')).not.toBeNull();
    big.querySelector('img')!.dispatchEvent(new Event(end));
    expect(big.querySelector('canvas')).toBeNull();
  });

  it.each([
    ['the big one is already there', true, true],
    ['the one of the row did not load either', false, false],
  ])('adds nothing when %s', (_, near, big) => {
    canvas();
    const frame = picture(big);
    holdPicture(picture(near), frame);
    expect(frame.querySelector('canvas')).toBeNull();
  });

  it('no picture on either side: nothing breaks', () => {
    expect(() => holdPicture(null, document.createElement('div'))).not.toThrow();
  });
});
