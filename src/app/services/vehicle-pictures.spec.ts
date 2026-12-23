import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { errorInterceptor } from './error.interceptor';
import { NotificationService } from './notification.service';
import { VehiclePictures } from './vehicle-pictures';

describe('VehiclePictures', () => {
  let http: HttpTestingController;
  let pictures: VehiclePictures;
  const toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `v${i + 1}`);
  const asked = () => http.match((r) => r.url.includes('/vehicles/'));

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        VehiclePictures,
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: NotificationService, useValue: toast },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    pictures = TestBed.inject(VehiclePictures);
  });
  afterEach(() => http.verify());

  it('a foto que falha não avisa nada: o carro é desenhado', () => {
    pictures.load(['v1', 'v2', 'v3']);
    const [a, b, c] = asked();
    a.flush({ message: 'x' }, { status: 500, statusText: 'x' });
    b.flush({ message: 'x' }, { status: 403, statusText: 'x' });
    c.error(new ProgressEvent('error'));
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
    expect(pictures.of('v1', 'Polo')).toEqual({ model: 'Polo' });
  });

  it('mais de 12 carros: pede 12 fotos, uma vez cada; os outros são desenhados', () => {
    pictures.load(ids(14));
    const requests = asked();
    expect(requests.length).toBe(12);
    requests[0].flush({ photoUrl: 'https://exemplo.test/1.jpg', type: 'CAR', model: 'Polo', color: null });
    requests.slice(1).forEach((r) => r.flush({}));
    expect(pictures.of('v1', null).photoUrl).toBe('https://exemplo.test/1.jpg');
    expect(pictures.of('v13', 'Onix')).toEqual({ model: 'Onix' });
    pictures.load(ids(14));
    expect(asked().length).toBe(0);
  });
});
