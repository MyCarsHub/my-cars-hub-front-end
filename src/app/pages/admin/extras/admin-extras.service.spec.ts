import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../../environments/environment';
import { AdminExtrasService } from './admin-extras.service';

describe('AdminExtrasService', () => {
  let http: HttpTestingController;
  let service: AdminExtrasService;
  const base = `${environment.apiUrl}/admin/billing/extra-charges`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(AdminExtrasService);
  });

  afterEach(() => http.verify());

  it('lê a lista sem parâmetros (os filtros são da tela)', () => {
    service.attention().subscribe();
    const req = http.expectOne(base);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys()).toEqual([]);
    req.flush({ rows: [], poster: null });
  });

  it.each([
    ['ADOPT', 'adopt'],
    ['WITHDRAW', 'withdraw'],
    ['CANCEL', 'cancel'],
  ] as const)('%s faz POST em /{id}/%s', (action, path) => {
    service.resolve('x-1', action).subscribe();
    const req = http.expectOne(`${base}/x-1/${path}`);
    expect(req.request.method).toBe('POST');
    req.flush({});
  });
});
