import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import {
  Owner,
  OwnerDetail,
  OwnerQuickRequest,
  OwnerRequest,
} from '../types/owner.types';

const API = environment.apiUrl;

/** Proprietários (`/v1/owners`). O repasse por período fica em `OwnerPayoutPeriodsService`. */
@Injectable({ providedIn: 'root' })
export class OwnersService {
  private readonly http = inject(HttpClient);

  list(): Observable<Owner[]> {
    return this.http.get<Owner[]>(`${API}/owners`);
  }

  get(id: string, context?: HttpContext): Observable<OwnerDetail> {
    return this.http.get<OwnerDetail>(`${API}/owners/${id}`, { context });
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
}
