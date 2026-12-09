import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { environment } from '../../../../environments/environment';
import { AdminPartnersService } from './admin-partners.service';

const API = environment.apiUrl;

describe('AdminPartnersService (contrato /v1/admin/partners)', () => {
  let service: AdminPartnersService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AdminPartnersService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lista: GET /admin/partners; corpo nulo vira lista vazia', () => {
    let got: unknown;
    service.list().subscribe((list) => (got = list));
    const req = http.expectOne(`${API}/admin/partners`);
    expect(req.request.method).toBe('GET');
    req.flush(null);
    expect(got).toEqual([]);
  });

  it('detalhe: GET /admin/partners/{companyId}', () => {
    service.detail('co 1').subscribe();
    const req = http.expectOne(`${API}/admin/partners/co%201`);
    expect(req.request.method).toBe('GET');
    req.flush({});
  });

  it('tornar parceiro: POST {companyId, planCode, code}', () => {
    service.create({ companyId: 'co-1', planCode: 'PRO_MONTHLY_STRIPE', code: 'FKM' }).subscribe();
    const req = http.expectOne(`${API}/admin/partners`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ companyId: 'co-1', planCode: 'PRO_MONTHLY_STRIPE', code: 'FKM' });
    req.flush({});
  });

  it('trocar plano: PUT /admin/partners/{companyId}/plan {planCode}', () => {
    service.changePlan('co-1', 'SCALE_MONTHLY_STRIPE').subscribe();
    const req = http.expectOne(`${API}/admin/partners/co-1/plan`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ planCode: 'SCALE_MONTHLY_STRIPE' });
    req.flush({});
  });

  it('remover: DELETE /admin/partners/{companyId}', () => {
    service.remove('co-1').subscribe();
    const req = http.expectOne(`${API}/admin/partners/co-1`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('busca de empresa: a mesma de /admin/companies, com search e 6 resultados', () => {
    let got: unknown;
    service.searchCompanies('  fkm ').subscribe((list) => (got = list));
    const req = http.expectOne((r) => r.url === `${API}/admin/companies`);
    expect(req.request.params.get('search')).toBe('fkm');
    expect(req.request.params.get('size')).toBe('6');
    req.flush({
      content: [
        {
          id: 'co-1',
          name: 'FKM Veiculos',
          documentMasked: '12.***.***/0001-00',
          planName: 'Trial',
          subscriptionStatus: 'TRIALING',
          trialEndsAt: '2026-12-12T00:00:00',
        },
      ],
      page: 0,
      size: 6,
      total: 1,
    });
    expect(got).toEqual([
      {
        id: 'co-1',
        name: 'FKM Veiculos',
        documentMasked: '12.***.***/0001-00',
        planName: 'Trial',
        subscriptionStatus: 'TRIALING',
        trialEndsAt: '2026-12-12T00:00:00',
      },
    ]);
  });

  it('planos: GET /billing/plans', () => {
    service.plans().subscribe();
    http.expectOne(`${API}/billing/plans`).flush([]);
  });
});
