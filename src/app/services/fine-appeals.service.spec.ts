import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { environment } from '../../environments/environment';
import { FineAppealsService } from './fine-appeals.service';

/** FEAT-0674/0675 — as rotas e os corpos do controlador de recursos (V211). */
describe('FineAppealsService', () => {
  const base = `${environment.apiUrl}/fines/fine-1/appeals`;
  let service: FineAppealsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(FineAppealsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('registra, edita, responde e exclui no recurso da multa', () => {
    const body = { instance: 'JARI' as const, filedDate: '2026-12-15' };
    service.file('fine-1', body).subscribe();
    const post = http.expectOne(base);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual(body);
    post.flush({});

    service.update('fine-1', 'ap-1', body).subscribe();
    expect(http.expectOne(`${base}/ap-1`).request.method).toBe('PUT');

    service.decide('fine-1', 'ap-1', { result: 'REJECTED', resultDate: '2026-12-17' }).subscribe();
    const result = http.expectOne(`${base}/ap-1/result`);
    expect(result.request.method).toBe('PUT');
    expect(result.request.body).toEqual({ result: 'REJECTED', resultDate: '2026-12-17' });

    service.remove('fine-1', 'ap-1').subscribe();
    expect(http.match((r) => r.method === 'DELETE' && r.url === `${base}/ap-1`).length).toBe(1);
  });

  it('anexo: multipart no campo file, URL assinada e remoção', () => {
    const file = new File(['%PDF-1.7'], 'r.pdf', { type: 'application/pdf' });
    service.uploadDocument('fine-1', 'ap-1', file).subscribe();
    const up = http.expectOne(`${base}/ap-1/documents`);
    expect(up.request.method).toBe('POST');
    expect((up.request.body as FormData).get('file')).toBe(file);

    service.documentSignedUrl('fine-1', 'ap-1', 'doc-1').subscribe();
    expect(http.expectOne(`${base}/ap-1/documents/doc-1/signed-url`).request.method).toBe('GET');

    service.deleteDocument('fine-1', 'ap-1', 'doc-1').subscribe();
    expect(http.expectOne(`${base}/ap-1/documents/doc-1`).request.method).toBe('DELETE');
  });
});
