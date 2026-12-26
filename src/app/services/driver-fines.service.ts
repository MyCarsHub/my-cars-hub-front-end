import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import type {
  DriverFine,
  DriverFineBody,
  DriverFinesSummary,
  DriverLookup,
  DriverLookupStatus,
  DriverPage,
} from '../types/driver-fine.types';
import { ownedErrors } from './http-errors.context';

const FINES = `${environment.apiUrl}/driver/fines`;
const LOOKUP = `${environment.apiUrl}/driver/fine-lookup`;

/** The fines of his own car, and the lookup of them. The space and the car come from the token. */
@Injectable({ providedIn: 'root' })
export class DriverFinesService {
  private readonly http = inject(HttpClient);

  list(page: number, size: number): Observable<DriverPage<DriverFine>> {
    return this.http.get<DriverPage<DriverFine>>(FINES, {
      params: { page, size },
      context: ownedErrors(),
    });
  }

  summary(): Observable<DriverFinesSummary> {
    return this.http.get<DriverFinesSummary>(`${FINES}/summary`, { context: ownedErrors() });
  }

  get(id: string): Observable<DriverFine> {
    return this.http.get<DriverFine>(`${FINES}/${id}`, { context: ownedErrors() });
  }

  create(body: DriverFineBody): Observable<DriverFine> {
    return this.http.post<DriverFine>(FINES, body, { context: ownedErrors() });
  }

  update(id: string, body: DriverFineBody): Observable<DriverFine> {
    return this.http.put<DriverFine>(`${FINES}/${id}`, body, { context: ownedErrors() });
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${FINES}/${id}`, { context: ownedErrors() });
  }

  pay(id: string, paidDate: string): Observable<DriverFine> {
    return this.http.post<DriverFine>(
      `${FINES}/${id}/pay`,
      { paidDate },
      { context: ownedErrors() },
    );
  }

  lookupStatus(): Observable<DriverLookupStatus> {
    return this.http.get<DriverLookupStatus>(LOOKUP, { context: ownedErrors() });
  }

  /** `null` = the free one. A paid one takes exactly the price he saw and confirmed. */
  lookup(
    acceptedPriceCents: number | null,
  ): Observable<{ lookup: DriverLookup; replayed: boolean }> {
    return this.http.post<{ lookup: DriverLookup; replayed: boolean }>(
      LOOKUP,
      { acceptedPriceCents },
      { context: ownedErrors() },
    );
  }

  lookupHistory(page: number, size: number): Observable<DriverPage<DriverLookup>> {
    return this.http.get<DriverPage<DriverLookup>>(`${LOOKUP}/history`, {
      params: { page, size },
      context: ownedErrors(),
    });
  }
}
