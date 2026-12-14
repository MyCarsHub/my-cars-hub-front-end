import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpContext } from '@angular/common/http';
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
});
