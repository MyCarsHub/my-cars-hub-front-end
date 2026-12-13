import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../environments/environment';
import { OwnersService } from './owners.service';

const API = environment.apiUrl;

describe('OwnersService', () => {
  let svc: OwnersService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    svc = TestBed.inject(OwnersService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('fala com as rotas de proprietários', () => {
    svc.list().subscribe();
    http.expectOne(`${API}/owners`).flush([]);
    svc.get('o1').subscribe();
    http.expectOne(`${API}/owners/o1`).flush({});
    svc.quickCreate({ fullName: 'A', document: '52998224725', consent: true }).subscribe();
    const quick = http.expectOne(`${API}/owners/quick`);
    expect(quick.request.method).toBe('POST');
    quick.flush({});
    svc.remove('o1').subscribe();
    const del = http.expectOne(`${API}/owners/o1`);
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
  });

  it('fala com as rotas do repasse, com o mês no caminho ou na query', () => {
    svc.summary('2026-12').subscribe();
    http.expectOne(`${API}/owner-payouts?month=2026-12`).flush({});
    svc.history('o1').subscribe();
    http.expectOne(`${API}/owners/o1/payouts`).flush([]);
    svc.month('o1', '2026-12').subscribe();
    http.expectOne(`${API}/owners/o1/payouts/2026-12`).flush({});
    svc.mark('o1', '2026-12').subscribe();
    const mark = http.expectOne(`${API}/owners/o1/payouts/2026-12/mark`);
    expect(mark.request.method).toBe('POST');
    mark.flush({});
    svc.unmark('o1', '2026-12').subscribe();
    const undo = http.expectOne(`${API}/owners/o1/payouts/2026-12/mark`);
    expect(undo.request.method).toBe('DELETE');
    undo.flush(null);
  });
});
