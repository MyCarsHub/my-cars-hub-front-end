import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import type {
  RentalInvoiceIssueData,
  RentalInvoiceMarkResult,
  RentalInvoiceMonth,
  RentalInvoiceQuery,
  RentalInvoiceReason,
  RentalInvoiceRef,
} from '../types/rental-invoice.types';
import { OWNED_HTTP_ERRORS } from './http-errors.context';

const API = `${environment.apiUrl}/rental-invoices`;
const chargePath = (ref: RentalInvoiceRef): string => `${API}/${encodeURIComponent(ref.chargeId)}`;

/**
 * Notas do aluguel. O app ajuda a emitir: guarda o número da nota, não envia nada ao governo. A
 * empresa sai do token. Nada daqui fica em cache: a nota aberta leva CPF e endereço.
 * Toda chamada é `OWNED_HTTP_ERRORS`: a tela traduz a falha uma vez só, sem o aviso geral por cima.
 */
@Injectable({ providedIn: 'root' })
export class RentalInvoicesService {
  private readonly http = inject(HttpClient);
  private readonly context = new HttpContext().set(OWNED_HTTP_ERRORS, true);

  month(query: RentalInvoiceQuery): Observable<RentalInvoiceMonth> {
    let params = new HttpParams().set('month', query.month);
    if (query.paid != null) params = params.set('paid', query.paid);
    if (query.driverId) params = params.set('driverId', query.driverId);
    if (query.ownerCar != null) params = params.set('ownerCar', query.ownerCar);
    return this.http.get<RentalInvoiceMonth>(API, { params, context: this.context });
  }

  /** O servidor registra quem abriu: chamar só quando a pessoa abre a nota. */
  issueData(ref: RentalInvoiceRef): Observable<RentalInvoiceIssueData> {
    return this.http.get<RentalInvoiceIssueData>(`${chargePath(ref)}/issue-data`, {
      params: { scope: ref.scope },
      context: this.context,
    });
  }

  markIssued(
    ref: RentalInvoiceRef,
    noteNumber: string,
    issuedOn: string,
  ): Observable<RentalInvoiceMarkResult> {
    const body = { scope: ref.scope, noteNumber, issuedOn };
    return this.http.post<RentalInvoiceMarkResult>(`${chargePath(ref)}/issued`, body, {
      context: this.context,
    });
  }

  correct(
    ref: RentalInvoiceRef,
    noteNumber: string,
    issuedOn: string,
  ): Observable<RentalInvoiceMarkResult> {
    const body = { scope: ref.scope, noteNumber, issuedOn };
    return this.http.patch<RentalInvoiceMarkResult>(`${chargePath(ref)}/issued`, body, {
      context: this.context,
    });
  }

  markNotNeeded(
    ref: RentalInvoiceRef,
    reasonCode: RentalInvoiceReason,
    reasonText: string | null,
  ): Observable<RentalInvoiceMarkResult> {
    const body = { scope: ref.scope, reasonCode, ...(reasonText ? { reasonText } : {}) };
    return this.http.post<RentalInvoiceMarkResult>(`${chargePath(ref)}/not-needed`, body, {
      context: this.context,
    });
  }

  undo(ref: RentalInvoiceRef): Observable<RentalInvoiceMarkResult> {
    return this.http.delete<RentalInvoiceMarkResult>(`${chargePath(ref)}/mark`, {
      params: { scope: ref.scope },
      context: this.context,
    });
  }

  export(month: string, scope: 'ALL' | 'PENDING'): Observable<Blob> {
    return this.http.get(`${API}/export`, {
      params: { month, scope },
      responseType: 'blob',
      context: this.context,
    });
  }
}
