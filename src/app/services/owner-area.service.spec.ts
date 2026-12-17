import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../environments/environment';
import { OwnerAreaService } from './owner-area.service';

describe('OwnerAreaService', () => {
  let http: HttpTestingController;
  let service: OwnerAreaService;
  const API = `${environment.apiUrl}/owner-area`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(OwnerAreaService);
  });

  afterEach(() => http.verify());

  it('só faz GET em /owner-area, sem id de empresa nem de proprietário', () => {
    service.profile().subscribe();
    service.vehicles().subscribe();
    service.fines().subscribe();
    for (const path of ['me', 'vehicles', 'fines']) {
      const req = http.expectOne(`${API}/${path}`);
      expect(req.request.method).toBe('GET');
      req.flush(path === 'me' ? { ownerName: 'A', companyName: 'B' } : []);
    }
  });

  it('repasse: mês opcional em ?month=AAAA-MM', () => {
    let total = -1;
    service.payouts('2026-11').subscribe((p) => (total = p.totalCents));
    const req = http.expectOne((r) => r.url === `${API}/payouts`);
    expect(req.request.params.get('month')).toBe('2026-11');
    req.flush({ month: '2026-11', status: 'PAID', totalCents: 5000, paidAt: null, cars: [] });
    expect(total).toBe(5000);

    service.payouts().subscribe();
    const current = http.expectOne((r) => r.url === `${API}/payouts`);
    expect(current.request.params.has('month')).toBe(false);
    current.flush({ month: '2026-12', status: 'PENDING', totalCents: 0, paidAt: null, cars: null });
  });

  it('lista nula vira lista vazia', () => {
    let count = -1;
    service.vehicles().subscribe((v) => (count = v.length));
    http.expectOne(`${API}/vehicles`).flush(null);
    expect(count).toBe(0);
  });
});
