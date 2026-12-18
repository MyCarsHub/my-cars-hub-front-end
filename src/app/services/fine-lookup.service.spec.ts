import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FineLookupService } from './fine-lookup.service';
import { OWNED_HTTP_ERRORS } from './http-errors.context';

/** FEAT-0617 — `/v1/companies/current/fine-lookup` (FEAT-0595). */
describe('FineLookupService', () => {
  let httpGet: ReturnType<typeof vi.fn>;
  let httpPost: ReturnType<typeof vi.fn>;
  let service: FineLookupService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    httpGet = vi.fn(() => of({}));
    httpPost = vi.fn(() => of({}));
    TestBed.configureTestingModule({
      providers: [{ provide: HttpClient, useValue: { get: httpGet, post: httpPost } }],
    });
    service = TestBed.inject(FineLookupService);
  });

  it('uso do mês e busca do carro: leituras donas do próprio erro', () => {
    service.usage().subscribe();
    service.vehicle('v-1').subscribe();
    expect(String(httpGet.mock.calls[0][0])).toMatch(/\/companies\/current\/fine-lookup\/usage$/);
    expect(String(httpGet.mock.calls[1][0])).toMatch(/\/companies\/current\/fine-lookup\/vehicles\/v-1$/);
    for (const call of httpGet.mock.calls) {
      expect((call[1] as { context: HttpContext }).context.get(OWNED_HTTP_ERRORS)).toBe(true);
    }
  });

  it('"Buscar agora": POST sem o token de erro (o dono espera a resposta)', () => {
    service.lookupNow('v-1').subscribe();
    expect(String(httpPost.mock.calls[0][0])).toMatch(/\/fine-lookup\/vehicles\/v-1\/lookup-now$/);
    expect(httpPost.mock.calls[0][2]).toBeUndefined();
  });

  it('Buscador (FEAT-0676): estatísticas do período e últimas buscas paginadas, donas do erro', () => {
    service.stats('QUARTER').subscribe();
    service.history(0, 10).subscribe();
    const [statsUrl, statsOpts] = httpGet.mock.calls[0] as [string, { params: HttpParams; context: HttpContext }];
    const [histUrl, histOpts] = httpGet.mock.calls[1] as [string, { params: HttpParams; context: HttpContext }];
    expect(statsUrl).toMatch(/\/companies\/current\/fine-lookup\/stats$/);
    expect(statsOpts.params.get('period')).toBe('QUARTER');
    expect(histUrl).toMatch(/\/companies\/current\/fine-lookup\/history$/);
    expect(histOpts.params.get('page')).toBe('0');
    expect(histOpts.params.get('size')).toBe('10');
    expect(statsOpts.context.get(OWNED_HTTP_ERRORS)).toBe(true);
    expect(histOpts.context.get(OWNED_HTTP_ERRORS)).toBe(true);
  });
});
