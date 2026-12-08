import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import {
  ServiceInvoiceFilter,
  ServiceInvoiceIssueData,
  ServiceInvoiceItem,
  ServiceInvoiceList,
  ServiceInvoicePdfUrl,
} from '../../../types/admin-service-invoice.types';

const BASE = `${environment.apiUrl}/admin/service-invoices`;

/** O que acompanha o PDF ao anexar. */
export interface AttachServiceInvoice {
  file: File;
  /** Número da nota (opcional); vazio não vai. */
  noteNumber: string | null;
  /** `true` = já manda o e-mail com o PDF para a locadora. */
  send: boolean;
}

/**
 * Notas fiscais da assinatura (admin). Sem cache em sinal: a página é a única leitora e recarrega
 * depois de cada ação. Toda chamada é `OWNED_HTTP_ERRORS`: a tela (ou a folha) traduz a falha
 * no lugar onde ela aconteceu, sem o toast genérico por cima.
 */
@Injectable({ providedIn: 'root' })
export class AdminServiceInvoicesService {
  private readonly http = inject(HttpClient);
  private readonly context = (): HttpContext => new HttpContext().set(OWNED_HTTP_ERRORS, true);

  list(filter: ServiceInvoiceFilter): Observable<ServiceInvoiceList> {
    const params = new HttpParams().set('filter', filter);
    return this.http.get<ServiceInvoiceList>(BASE, { params, context: this.context() });
  }

  /** Dados para copiar no Emissor. O servidor grava trilha de auditoria (documento completo). */
  issueData(paymentId: string): Observable<ServiceInvoiceIssueData> {
    return this.http.get<ServiceInvoiceIssueData>(`${this.one(paymentId)}/issue-data`, {
      context: this.context(),
    });
  }

  /**
   * Anexa o PDF (multipart) e, com `send`, envia o e-mail com o PDF para a locadora. Devolve a
   * linha atualizada: se o e-mail falhou, a nota fica salva e a linha volta `SAVED` (200, não erro).
   */
  attach(paymentId: string, body: AttachServiceInvoice): Observable<ServiceInvoiceItem> {
    const form = new FormData();
    form.append('file', body.file, body.file.name);
    const number = body.noteNumber?.trim();
    if (number) form.append('noteNumber', number);
    form.append('send', String(body.send));
    return this.http.post<ServiceInvoiceItem>(this.one(paymentId), form, {
      context: this.context(),
    });
  }

  /** Reenvia o e-mail com o PDF. Falha do e-mail responde 503 com a mensagem do servidor. */
  resend(paymentId: string): Observable<unknown> {
    return this.http.post(`${this.one(paymentId)}/resend`, {}, { context: this.context() });
  }

  /** Troca o PDF (nota substituída no Emissor). Não reenvia. */
  replacePdf(paymentId: string, file: File): Observable<unknown> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.put(`${this.one(paymentId)}/pdf`, form, { context: this.context() });
  }

  cancel(paymentId: string): Observable<unknown> {
    return this.http.post(`${this.one(paymentId)}/cancel`, {}, { context: this.context() });
  }

  /** Signed URL curta do PDF, aberta no visualizador de documentos. */
  pdfUrl(paymentId: string): Observable<ServiceInvoicePdfUrl> {
    return this.http.get<ServiceInvoicePdfUrl>(`${this.one(paymentId)}/pdf`, {
      context: this.context(),
    });
  }

  private one(paymentId: string): string {
    return `${BASE}/${encodeURIComponent(paymentId)}`;
  }
}
