import { describe, expect, it } from 'vitest';

import type { RentalPhotoAngle, RentalPhotoDto } from '../../../types/rental.types';
import { CAR_ROUTE, PhotoRoute, routeForPhotos, routeProgress } from './rental-photo-route';

/**
 * V186 — o aluguel não guarda o próprio roteiro. Decisão do dono (2026-12-11): o lado com
 * foto de antes das 4 diagonais fica como estava; lado novo, ou com diagonal, pede as 18.
 */
const photo = (angle: string, beforeDiagonals = false): RentalPhotoDto => ({
  id: `p-${angle}`,
  rentalId: 'r1',
  kind: 'CHECKIN',
  angle: angle as RentalPhotoAngle,
  mimeType: 'image/jpeg',
  sizeBytes: 1,
  signedUrl: null,
  createdDate: '2026-12-11T10:00:00',
  beforeDiagonals,
});
const old = (angle: string) => photo(angle, true);
const OLD_14 = CAR_ROUTE.required.filter((a) => !a.value.endsWith('_CORNER')).map((a) => a.value);

describe('routeForPhotos / routeProgress (carro, diagonais)', () => {
  it('lado novo: as 18, mesmo sem diagonal tirada', () => {
    expect(routeForPhotos(CAR_ROUTE, [photo('FRONT')])).toBe(CAR_ROUTE);
    expect(routeProgress(CAR_ROUTE, [photo('FRONT')])).toEqual({ done: 1, total: 18 });
  });

  it('lado com foto de antes das diagonais e nenhuma diagonal: os 14, sem as 4 faltando', () => {
    const photos = OLD_14.map(old);
    const route = routeForPhotos(CAR_ROUTE, photos);

    expect(route.required.map((a) => a.value)).toEqual(OLD_14);
    expect(routeProgress(CAR_ROUTE, photos)).toEqual({ done: 14, total: 14 });
  });

  it('lado de antes que ganhou foto nova (sem diagonal) continua de antes', () => {
    expect(routeProgress(CAR_ROUTE, [old('FRONT'), photo('BACK')])).toEqual({ done: 2, total: 14 });
  });

  it('lado de antes com alguma diagonal: as 18', () => {
    expect(routeProgress(CAR_ROUTE, [old('FRONT'), photo('REAR_RIGHT_CORNER')])).toEqual({
      done: 2,
      total: 18,
    });
  });

  it('moto segue o roteiro do servidor', () => {
    const moto: PhotoRoute = { motorcycle: true, required: CAR_ROUTE.required.slice(0, 2), optional: [] };
    expect(routeForPhotos(moto, [old('FRONT')])).toBe(moto);
  });
});
