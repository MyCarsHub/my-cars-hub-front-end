import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import {
  Owner,
  OwnerDetail,
  OwnerPayoutMonth,
  OwnerPayoutRow,
  OwnerPayoutSummary,
  OwnerQuickRequest,
  OwnerRequest,
} from '../types/owner.types';

const API = environment.apiUrl;

/** Proprietários (`/v1/owners`) e repasse mensal (`/v1/owner-payouts`, `/v1/owners/{id}/payouts`). */
@Injectable({ providedIn: 'root' })
export class OwnersService {
  private readonly http = inject(HttpClient);

  list(): Observable<Owner[]> {
    return this.http.get<Owner[]>(`${API}/owners`);
  }

  get(id: string): Observable<OwnerDetail> {
    return this.http.get<OwnerDetail>(`${API}/owners/${id}`);
  }

  create(payload: OwnerRequest): Observable<Owner> {
    return this.http.post<Owner>(`${API}/owners`, payload);
  }

  /** Cadastro rápido do formulário do veículo: nome, CPF ou CNPJ e o aceite. */
  quickCreate(payload: OwnerQuickRequest): Observable<Owner> {
    return this.http.post<Owner>(`${API}/owners/quick`, payload);
  }

  update(id: string, payload: OwnerRequest): Observable<Owner> {
    return this.http.put<Owner>(`${API}/owners/${id}`, payload);
  }

  remove(id: string): Observable<void> {
    return this.http.delete(`${API}/owners/${id}`, { responseType: 'text' }).pipe(map(() => void 0));
  }

  summary(month: string): Observable<OwnerPayoutSummary> {
    return this.http.get<OwnerPayoutSummary>(`${API}/owner-payouts`, {
      params: new HttpParams().set('month', month),
    });
  }

  history(ownerId: string): Observable<OwnerPayoutRow[]> {
    return this.http.get<OwnerPayoutRow[]>(`${API}/owners/${ownerId}/payouts`);
  }

  month(ownerId: string, month: string): Observable<OwnerPayoutMonth> {
    return this.http.get<OwnerPayoutMonth>(`${API}/owners/${ownerId}/payouts/${month}`);
  }

  /** Só registra: o dinheiro não passa pelo MyCarsHub. */
  mark(ownerId: string, month: string): Observable<OwnerPayoutMonth> {
    return this.http.post<OwnerPayoutMonth>(`${API}/owners/${ownerId}/payouts/${month}/mark`, {});
  }

  unmark(ownerId: string, month: string): Observable<void> {
    return this.http
      .delete(`${API}/owners/${ownerId}/payouts/${month}/mark`, { responseType: 'text' })
      .pipe(map(() => void 0));
  }
}
