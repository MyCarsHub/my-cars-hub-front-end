import { HttpClient, HttpParams } from '@angular/common/http';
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

const API = `${environment.apiUrl}/rental-invoices`;

/**
 * Notas do aluguel. O app ajuda a emitir: guarda o número da nota, não envia nada ao governo. A
 * empresa sai do token. Nada daqui fica em cache: a nota aberta leva CPF e endereço.
 */
@Injectable({ providedIn: 'root' })
export class RentalInvoicesService {
  private readonly http = inject(HttpClient);

  month(query: RentalInvoiceQuery): Observable<RentalInvoiceMonth> {
    let params = new HttpParams().set('month', query.month);
    if (query.q) params = params.set('q', query.q);
    if (query.paid != null) params = params.set('paid', query.paid);
    if (query.driverId) params = params.set('driverId', query.driverId);
    if (query.ownerCar != null) params = params.set('ownerCar', query.ownerCar);
    return this.http.get<RentalInvoiceMonth>(API, { params });
  }

  /** O servidor registra quem abriu: chamar só quando a pessoa abre a nota. */
  issueData(ref: RentalInvoiceRef): Observable<RentalInvoiceIssueData> {
    return this.http.get<RentalInvoiceIssueData>(`${API}/${ref.chargeId}/issue-data`, {
      params: { scope: ref.scope },
    });
  }

  markIssued(
    ref: RentalInvoiceRef,
    noteNumber: string,
    issuedOn: string,
  ): Observable<RentalInvoiceMarkResult> {
    const body = { scope: ref.scope, noteNumber, issuedOn };
    return this.http.post<RentalInvoiceMarkResult>(`${API}/${ref.chargeId}/issued`, body);
  }

  correct(
    ref: RentalInvoiceRef,
    noteNumber: string,
    issuedOn: string,
  ): Observable<RentalInvoiceMarkResult> {
    const body = { scope: ref.scope, noteNumber, issuedOn };
    return this.http.patch<RentalInvoiceMarkResult>(`${API}/${ref.chargeId}/issued`, body);
  }

  markNotNeeded(
    ref: RentalInvoiceRef,
    reasonCode: RentalInvoiceReason,
    reasonText: string | null,
  ): Observable<RentalInvoiceMarkResult> {
    const body = { scope: ref.scope, reasonCode, ...(reasonText ? { reasonText } : {}) };
    return this.http.post<RentalInvoiceMarkResult>(`${API}/${ref.chargeId}/not-needed`, body);
  }

  undo(ref: RentalInvoiceRef): Observable<RentalInvoiceMarkResult> {
    return this.http.delete<RentalInvoiceMarkResult>(`${API}/${ref.chargeId}/mark`, {
      params: { scope: ref.scope },
    });
  }

  export(month: string, scope: 'ALL' | 'PENDING'): Observable<Blob> {
    return this.http.get(`${API}/export`, { params: { month, scope }, responseType: 'blob' });
  }
}
