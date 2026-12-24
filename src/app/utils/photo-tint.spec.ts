import { describe, expect, it, vi } from 'vitest';

import { namedTint, photoTint, tintOf } from './photo-tint';

const pixels = (...colors: readonly (readonly number[])[]): Uint8ClampedArray =>
  new Uint8ClampedArray(colors.flatMap(([r, g, b, a = 255]) => [r, g, b, a]));

describe('photo tint', () => {
  it('a coloured car wins over the grey street around it', () => {
    const tint = tintOf(pixels([120, 120, 120], [130, 130, 130], [200, 20, 20], [120, 120, 120]))!;
    expect(tint.hue === 0 || tint.hue === 360).toBe(true);
    expect(tint.saturation).toBeGreaterThan(40);
  });

  it('never louder than the ceiling, never without a trace, null with nothing to read', () => {
    expect(tintOf(pixels([0, 255, 0]))).toEqual({ hue: 120, saturation: 52 });
    expect(tintOf(pixels([90, 90, 90]))!.saturation).toBe(6);
    expect(tintOf(pixels([200, 0, 0, 0]))).toBeNull();
  });

  it('the colour of the register, and a neutral for what it does not know', () => {
    expect(namedTint('AZUL METALIZADO').hue).toBe(216);
    expect(namedTint('Vermelho').hue).toBe(356);
    expect(namedTint('Preto').saturation).toBe(5);
    expect(namedTint(null)).toEqual(namedTint('fantasia'));
  });

  it('no photo, or one that does not open: null, never an error', async () => {
    expect(await photoTint(null, document)).toBeNull();
    const image = document.createElement('img');
    const make = vi.spyOn(document, 'createElement').mockReturnValue(image);
    const read = photoTint('/foto.jpg', document);
    image.onerror!(new Event('error'));
    expect(await read).toBeNull();
    expect(image.crossOrigin).toBe('anonymous');
    make.mockRestore();
  });
});
