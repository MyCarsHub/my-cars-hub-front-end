import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../environments/environment';
import { FinesService } from './fines.service';

/** Os parâmetros novos do `GET /v1/fines`: `paidBy`, `dueWithinDays` e `q` (até 100). */
describe('FinesService.list — parâmetros', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  function paramsOf(call: (s: FinesService) => void): URLSearchParams {
    const http = TestBed.inject(HttpTestingController);
    call(TestBed.inject(FinesService));
    const req = http.expectOne((r) => r.url === `${environment.apiUrl}/fines`);
    const params = new URLSearchParams(req.request.params.toString());
    req.flush({ content: [], totalElements: 0 });
    http.verify();
    return params;
  }

  it('manda paidBy, dueWithinDays e q aparado', () => {
    const p = paramsOf((s) => s.list({ paidBy: 'DRIVER', dueWithinDays: 7, q: '  RTA-2C81 ' }).subscribe());
    expect(p.get('paidBy')).toBe('DRIVER');
    expect(p.get('dueWithinDays')).toBe('7');
    expect(p.get('q')).toBe('RTA-2C81');
  });

  it('q vazio não vai; q longo é cortado em 100', () => {
    expect(paramsOf((s) => s.list({ q: '   ' }).subscribe()).has('q')).toBe(false);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    expect(paramsOf((s) => s.list({ q: 'x'.repeat(150) }).subscribe()).get('q')).toHaveLength(100);
  });
});
