import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpContext } from '@angular/common/http';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupSettingsService } from './fine-lookup-settings.service';
import { OWNED_HTTP_ERRORS } from './http-errors.context';

/** FEAT-0597 — `GET`/`PUT /v1/companies/current/fine-lookup-settings` (FEAT-0594). */
describe('FineLookupSettingsService', () => {
  let httpGet: ReturnType<typeof vi.fn>;
  let httpPut: ReturnType<typeof vi.fn>;
  let service: FineLookupSettingsService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    httpGet = vi.fn(() => of({}));
    httpPut = vi.fn(() => of({}));
    TestBed.configureTestingModule({
      providers: [{ provide: HttpClient, useValue: { get: httpGet, put: httpPut } }],
    });
    service = TestBed.inject(FineLookupSettingsService);
  });

  it('lê a configuração da empresa corrente, dona do próprio erro (sem toast)', () => {
    service.get().subscribe();
    expect(String(httpGet.mock.calls[0][0])).toMatch(/\/companies\/current\/fine-lookup-settings$/);
    const options = httpGet.mock.calls[0][1] as { context: HttpContext };
    expect(options.context.get(OWNED_HTTP_ERRORS)).toBe(true);
  });

  it('grava frequência, dia da semana e teto juntos, sem o token de erro (403 de escrita vira toast)', () => {
    service.update({ frequency: 'WEEKLY', manualCapCents: 8000, dayOfMonth: null, weekday: 3 }).subscribe();
    expect(String(httpPut.mock.calls[0][0])).toMatch(/\/companies\/current\/fine-lookup-settings$/);
    expect(httpPut.mock.calls[0][1]).toEqual({ frequency: 'WEEKLY', manualCapCents: 8000, dayOfMonth: null, weekday: 3 });
    expect(httpPut.mock.calls[0][2]).toBeUndefined();
  });
});
