import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../environments/environment';
import type { ChargesDue } from '../types/charges-due.types';
import { ChargesDueService } from './charges-due.service';
import { chargeDue, chargesDue, dueGroup } from './charges-due.testing';
import { OWNED_HTTP_ERRORS } from './http-errors.context';

const URL = `${environment.apiUrl}/charges/due`;

describe('ChargesDueService', () => {
  let http: HttpTestingController;
  let service: ChargesDueService;

  beforeEach(() => {
    sessionStorage.setItem('selectedCompanyId', 'company-1');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ChargesDueService);
  });
  afterEach(() => {
    http.verify();
    sessionStorage.removeItem('selectedCompanyId');
  });

  it('asks the most the server gives at once, and the screen owns the failure', () => {
    let got: ChargesDue | undefined;
    service.read().subscribe((due) => (got = due));
    const call = http.expectOne((r) => r.url === URL);
    expect(call.request.params.get('size')).toBe('100');
    expect(call.request.params.get('page')).toBe('0');
    expect(call.request.params.has('group')).toBe(false);
    expect(call.request.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    call.flush(chargesDue({ dueToday: dueGroup(chargeDue()) }));
    expect(got!.dueToday.items[0].owedCents).toBe(65000);
  });

  it('one group, for who shows only that one', () => {
    service.read('dueToday').subscribe();
    const call = http.expectOne((r) => r.url === URL);
    expect(call.request.params.get('group')).toBe('dueToday');
    // The ones left out keep their count, with no item: they are no reason for another page.
    call.flush({ ...chargesDue(), overdue: { count: 250, amountCents: 1, items: [] } });
    http.expectNone((r) => r.params.get('page') === '1');
  });

  it('a group past the first page is read to the end, and the count stays the total', () => {
    const many = Array.from({ length: 130 }, (_, i) =>
      chargeDue({ chargeId: `c${i}`, rentalId: `r${i}` }),
    );
    const page = (from: number) => ({
      ...chargesDue(),
      overdue: { count: 130, amountCents: 999, items: many.slice(from, from + 100) },
      dueToday: from ? { ...dueGroup(chargeDue()), items: [] } : dueGroup(chargeDue()),
    });
    let got: ChargesDue | undefined;
    service.read().subscribe((due) => (got = due));
    http.expectOne((r) => r.params.get('page') === '0').flush(page(0));
    expect(got).toBeUndefined();
    http.expectOne((r) => r.params.get('page') === '1').flush(page(100));
    expect(got!.overdue.items).toHaveLength(130);
    expect(got!.overdue.count).toBe(130);
    expect(got!.dueToday.items).toHaveLength(1);
  });

  it('a page that fails is a failure, never a shorter list', () => {
    let failed = false;
    service.read().subscribe({ error: () => (failed = true) });
    http
      .expectOne((r) => r.params.get('page') === '0')
      .flush({ ...chargesDue(), overdue: { count: 130, amountCents: 1, items: [chargeDue()] } });
    http
      .expectOne((r) => r.params.get('page') === '1')
      .flush(null, { status: 500, statusText: 'x' });
    expect(failed).toBe(true);
  });

  it('the company changed on the way: nothing of the one before is answered', () => {
    let got: ChargesDue | undefined;
    service.read().subscribe((due) => (got = due));
    sessionStorage.setItem('selectedCompanyId', 'company-2');
    http.expectOne((r) => r.url === URL).flush(chargesDue({ dueToday: dueGroup(chargeDue()) }));
    expect(got).toBeUndefined();
  });
});
