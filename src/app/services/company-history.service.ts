import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import type {
  CompanyHistoryPage,
  CompanyHistoryQuery,
  PersonHistoryResponse,
} from '../types/company-history.types';
import { ownedErrors } from './http-errors.context';

const BASE = `${environment.apiUrl}/company-history`;

/**
 * The company history (`/v1/company-history`). The company is the one of the token. No cache: the
 * state lives in the page, so nothing leaks when the person changes company. Each screen shows its
 * own failures.
 */
@Injectable({ providedIn: 'root' })
export class CompanyHistoryService {
  private readonly http = inject(HttpClient);

  list(query: CompanyHistoryQuery): Observable<CompanyHistoryPage> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') params = params.set(key, String(value));
    }
    return this.http.get<CompanyHistoryPage>(BASE, { params, context: ownedErrors() });
  }

  person(personId: string): Observable<PersonHistoryResponse> {
    return this.http.get<PersonHistoryResponse>(`${BASE}/people/${encodeURIComponent(personId)}`, {
      context: ownedErrors(),
    });
  }
}
