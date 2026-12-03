import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../../environments/environment';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { AdminChargesService } from './admin-charges.service';

describe('AdminChargesService (filtros e lote)', () => {
  let service: AdminChargesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AdminChargesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('a lista manda só os filtros preenchidos, a ordem e a página', () => {
    service
      .list({
        tab: 'FAILED',
        includeInternal: false,
        page: 2,
        sort: 'AMOUNT_DESC',
        q: '  manolo ',
        status: null,
        kind: 'CAUCAO',
        companyId: '',
        dueFrom: '2026-12-01',
        dueTo: '2026-12-08',
      })
      .subscribe();

    const req = http.expectOne((r) => r.url === `${environment.apiUrl}/admin/charges`);
    const p = req.request.params;
    expect(p.get('tab')).toBe('FAILED');
    expect(p.get('includeInternal')).toBe('false');
    expect(p.get('page')).toBe('2');
    expect(p.get('size')).toBe('20');
    expect(p.get('sort')).toBe('AMOUNT_DESC');
    expect(p.get('q')).toBe('manolo');
    expect(p.get('kind')).toBe('CAUCAO');
    expect(p.get('dueFrom')).toBe('2026-12-01');
    expect(p.get('dueTo')).toBe('2026-12-08');
    expect(p.has('status')).toBe(false);
    expect(p.has('companyId')).toBe(false);
    req.flush({});
  });

  it('retryable leva os mesmos filtros e as internas, sem aba nem página', () => {
    service.retryable({ companyId: 'co-1', status: 'FAILED' }, true, 'AMOUNT_DESC').subscribe();

    const req = http.expectOne((r) => r.url === `${environment.apiUrl}/admin/charges/retryable`);
    expect(req.request.params.get('companyId')).toBe('co-1');
    expect(req.request.params.get('status')).toBe('FAILED');
    expect(req.request.params.get('includeInternal')).toBe('true');
    expect(req.request.params.get('sort')).toBe('AMOUNT_DESC');
    expect(req.request.params.has('tab')).toBe(false);
    expect(req.request.params.has('page')).toBe(false);
    req.flush({ items: [], total: 0 });
  });

  it('sem ordem escolhida não vai sort (vale o padrão da aba no servidor)', () => {
    service.list({ tab: 'FAILED', includeInternal: false, sort: null }).subscribe();
    service.retryable({}, false, null).subscribe();
    const reqs = http.match(() => true);
    expect(reqs.map((r) => r.request.params.has('sort'))).toEqual([false, false]);
    reqs.forEach((r) => r.flush({}));
  });

  it('o retry do lote é o mesmo POST, com o erro sendo da tela (sem aviso solto)', () => {
    service.retryInBatch('ch-1', { reason: 'GATEWAY_FAILURE', note: null }).subscribe();

    const req = http.expectOne(`${environment.apiUrl}/admin/charges/ch-1/retry`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ reason: 'GATEWAY_FAILURE', note: null });
    expect(req.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    req.flush({});
  });
});
