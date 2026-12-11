import { describe, expect, it } from 'vitest';

import type { RentalPhotoAngle, RentalPhotoDto } from '../../../types/rental.types';
import { CAR_ROUTE, PhotoRoute, routeForPhotos, routeProgress } from './rental-photo-route';

/**
 * V186 — o aluguel não guarda o próprio roteiro. Decisão do dono (2026-12-11): o lado feito
 * antes das 4 diagonais fica como estava; só lado novo, ou com diagonal, pede as 18.
 */
const photo = (angle: string): RentalPhotoDto => ({
  id: `p-${angle}`,
  rentalId: 'r1',
  kind: 'CHECKIN',
  angle: angle as RentalPhotoAngle,
  mimeType: 'image/jpeg',
  sizeBytes: 1,
  signedUrl: null,
  createdDate: '2026-12-11T10:00:00',
});
const OLD_14 = CAR_ROUTE.required.filter((a) => !a.value.endsWith('_CORNER')).map((a) => a.value);

describe('routeForPhotos / routeProgress (carro, diagonais)', () => {
  it('lado sem laudo: as 18, mesmo sem diagonal tirada', () => {
    expect(routeForPhotos(CAR_ROUTE, [photo('FRONT')], false)).toBe(CAR_ROUTE);
    expect(routeProgress(CAR_ROUTE, [photo('FRONT')])).toEqual({ done: 1, total: 18 });
  });

  it('lado com laudo e sem diagonal: os 14 de antes, sem as 4 como faltando', () => {
    const photos = OLD_14.map(photo);
    const route = routeForPhotos(CAR_ROUTE, photos, true);

    expect(route.required.map((a) => a.value)).toEqual(OLD_14);
    expect(routeProgress(CAR_ROUTE, photos, true)).toEqual({ done: 14, total: 14 });
  });

  it('lado com laudo e alguma diagonal: as 18', () => {
    expect(routeProgress(CAR_ROUTE, [photo('FRONT'), photo('REAR_RIGHT_CORNER')], true)).toEqual({
      done: 2,
      total: 18,
    });
  });

  it('moto segue o roteiro do servidor', () => {
    const moto: PhotoRoute = { motorcycle: true, required: CAR_ROUTE.required.slice(0, 2), optional: [] };
    expect(routeForPhotos(moto, [photo('FRONT')], true)).toBe(moto);
  });
});
