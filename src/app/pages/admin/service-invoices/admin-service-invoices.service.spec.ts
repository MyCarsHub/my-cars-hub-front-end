import { HttpContext, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../../environments/environment';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { AdminServiceInvoicesService } from './admin-service-invoices.service';

const BASE = `${environment.apiUrl}/admin/service-invoices`;
const pdf = (): File => new File(['%PDF-1.7'], 'NFSe-15.pdf', { type: 'application/pdf' });

describe('AdminServiceInvoicesService', () => {
  let http: HttpTestingController;
  let service: AdminServiceInvoicesService;
  const owned = (context: HttpContext): boolean => context.get(OWNED_HTTP_ERRORS);

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(AdminServiceInvoicesService);
  });

  afterEach(() => http.verify());

  it.each(['PENDING', 'SENT', 'ALL'] as const)(
    'lista com filter=%s e a tela é dona do erro',
    (filter) => {
      service.list(filter).subscribe();
      const req = http.expectOne((r) => r.url === BASE);
      expect(req.request.method).toBe('GET');
      expect(req.request.params.get('filter')).toBe(filter);
      expect(req.request.params.keys()).toEqual(['filter']);
      expect(owned(req.request.context)).toBe(true);
      req.flush({
        summary: { pendingCount: 0, pendingAmountCents: 0, sentThisMonthCount: 0 },
        items: [],
      });
    },
  );

  it('busca os dados do Emissor pelo id do pagamento (escapado)', () => {
    service.issueData('pay 1/2').subscribe();
    const req = http.expectOne(`${BASE}/pay%201%2F2/issue-data`);
    expect(req.request.method).toBe('GET');
    expect(owned(req.request.context)).toBe(true);
    req.flush({});
  });

  it('anexa em multipart: arquivo, número sem espaços e send=true', () => {
    const file = pdf();
    service.attach('pay-1', { file, noteNumber: ' 15 ', send: true }).subscribe();
    const req = http.expectOne(`${BASE}/pay-1`);
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect((body.get('file') as File).name).toBe('NFSe-15.pdf');
    expect(body.get('noteNumber')).toBe('15');
    expect(body.get('send')).toBe('true');
    expect(owned(req.request.context)).toBe(true);
    req.flush({});
  });

  it('salvar sem enviar manda send=false e não manda número vazio', () => {
    service.attach('pay-1', { file: pdf(), noteNumber: '  ', send: false }).subscribe();
    const req = http.expectOne(`${BASE}/pay-1`);
    const body = req.request.body as FormData;
    expect(body.get('send')).toBe('false');
    expect(body.has('noteNumber')).toBe(false);
    req.flush({});
  });

  it('reenvia, troca o PDF (PUT multipart), cancela e pede o PDF', () => {
    service.resend('pay-1').subscribe();
    const resend = http.expectOne(`${BASE}/pay-1/resend`);
    expect(resend.request.method).toBe('POST');
    expect(owned(resend.request.context)).toBe(true);
    resend.flush({});

    service.replacePdf('pay-1', pdf()).subscribe();
    const replace = http.expectOne(`${BASE}/pay-1/pdf`);
    expect(replace.request.method).toBe('PUT');
    expect((replace.request.body as FormData).get('file')).toBeInstanceOf(File);
    expect(owned(replace.request.context)).toBe(true);
    replace.flush({});

    service.cancel('pay-1').subscribe();
    const cancel = http.expectOne(`${BASE}/pay-1/cancel`);
    expect(cancel.request.method).toBe('POST');
    expect(owned(cancel.request.context)).toBe(true);
    cancel.flush({});

    let url = '';
    service.pdfUrl('pay-1').subscribe((r) => (url = r.url));
    const get = http.expectOne(`${BASE}/pay-1/pdf`);
    expect(get.request.method).toBe('GET');
    expect(owned(get.request.context)).toBe(true);
    get.flush({ url: 'https://signed.example/nf.pdf' });
    expect(url).toBe('https://signed.example/nf.pdf');
  });
});
