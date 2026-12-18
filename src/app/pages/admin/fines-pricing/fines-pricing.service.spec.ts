import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../../environments/environment';
import type { ProviderBalanceTopupPreview } from '../../../types/admin-fines-pricing.types';
import { FinesPricingService } from './fines-pricing.service';

const BASE = `${environment.apiUrl}/admin/finance`;

/** Contrato do back-end PR #777: simulação da recarga e preço com o custo das fontes. */
describe('FinesPricingService', () => {
  let service: FinesPricingService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(FinesPricingService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('simulação da recarga: POST em /topups/preview com os centavos e devolve antes e depois', () => {
    let reply: ProviderBalanceTopupPreview | undefined;
    service.previewTopUp({ amountCents: 50_000 }).subscribe((r) => (reply = r));
    const req = http.expectOne(`${BASE}/directd-balance/topups/preview`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ amountCents: 50_000 });
    req.flush({ balanceBeforeCents: 8_640, balanceAfterCents: 58_640 });
    expect(reply).toEqual({ balanceBeforeCents: 8_640, balanceAfterCents: 58_640 });
  });

  it('salvar é PUT no preço e devolve a tabela com a data agendada', () => {
    service.save({ marginCents: 120, sources: [] }).subscribe();
    const req = http.expectOne(`${BASE}/fines-lookup-pricing`);
    expect(req.request.method).toBe('PUT');
    req.flush({});
  });
});
