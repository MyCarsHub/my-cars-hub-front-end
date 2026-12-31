import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../environments/environment';
import { OwnerPayoutRow, OwnerPayoutSummary } from '../types/owner.types';
import { OWNED_HTTP_ERRORS } from './http-errors.context';
import { OwnerPayoutPeriodsService } from './owner-payout-periods.service';

const API = environment.apiUrl;

describe('OwnerPayoutPeriodsService', () => {
  let service: OwnerPayoutPeriodsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OwnerPayoutPeriodsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('marcar, repassar a diferença e os dois desfazer: a falha é dita na tela, sem o aviso geral por cima', () => {
    const body = { paidOn: null, amountCents: null, end: '2026-12-13', expectedTotalCents: 1 };
    service.mark('o1', 'k', body).subscribe();
    service.settle('o1', 'k', body).subscribe();
    service.undoComplement('o1', 'k').subscribe();
    service.unmark('o1', 'k').subscribe();
    const sent = http.match(() => true);
    expect(sent.map((r) => r.request.context.get(OWNED_HTTP_ERRORS))).toEqual([true, true, true, true]);
  });

  it('o mês vem de uma só chamada e chega como o back mandou (sem soma na tela)', () => {
    const body: OwnerPayoutSummary = {
      month: '2026-12',
      pendingCents: 777,
      pendingCount: 1,
      paidCents: 0,
      paidCount: 0,
      ownerCount: 1,
      owners: [],
    };
    let got: OwnerPayoutSummary | undefined;
    service.month('2026-12').subscribe((s) => (got = s));
    const req = http.expectOne((r) => r.url === `${API}/owner-payouts`);
    expect(req.request.params.get('month')).toBe('2026-12');
    req.flush(body);
    expect(got).toEqual(body);
  });

  it('o histórico do proprietário são os meses do back', () => {
    let got: OwnerPayoutRow[] | undefined;
    service.history('o1').subscribe((r) => (got = r));
    http.expectOne(`${API}/owners/o1/payouts`).flush([]);
    expect(got).toEqual([]);
  });
});
