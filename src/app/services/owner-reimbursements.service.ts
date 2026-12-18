import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import { AttachmentUrl, Reimbursement, ReimbursementRequest } from '../types/owner-period.types';

const API = environment.apiUrl;

/** Reembolsos ao proprietário (`/v1/owner-reimbursements`): pedágio e afins, por carro. */
@Injectable({ providedIn: 'root' })
export class OwnerReimbursementsService {
  private readonly http = inject(HttpClient);

  list(filter: { vehicleId?: string; from?: string; to?: string }): Observable<Reimbursement[]> {
    let params = new HttpParams();
    if (filter.vehicleId) params = params.set('vehicleId', filter.vehicleId);
    if (filter.from) params = params.set('from', filter.from);
    if (filter.to) params = params.set('to', filter.to);
    return this.http.get<Reimbursement[]>(`${API}/owner-reimbursements`, { params });
  }

  create(body: ReimbursementRequest): Observable<Reimbursement> {
    return this.http.post<Reimbursement>(`${API}/owner-reimbursements`, body);
  }

  update(id: string, body: ReimbursementRequest): Observable<Reimbursement> {
    return this.http.put<Reimbursement>(`${API}/owner-reimbursements/${id}`, body);
  }

  remove(id: string): Observable<void> {
    return this.http
      .delete(`${API}/owner-reimbursements/${id}`, { responseType: 'text' })
      .pipe(map(() => void 0));
  }

  /** Foto ou PDF do comprovante (ex.: extrato da tag). */
  attach(id: string, file: File): Observable<Reimbursement> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<Reimbursement>(`${API}/owner-reimbursements/${id}/attachment`, form);
  }

  attachmentUrl(id: string): Observable<AttachmentUrl> {
    return this.http.get<AttachmentUrl>(`${API}/owner-reimbursements/${id}/attachment-url`);
  }
}
