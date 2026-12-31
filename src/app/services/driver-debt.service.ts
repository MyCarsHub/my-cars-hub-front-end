import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';

import { environment } from '../../environments/environment';
import type { DriverDebtDto } from '../types/charge-resolution.types';
import { parseApiError } from './api-error';
import { ownedErrors } from './http-errors.context';

/** What a driver still owes the company in rental charges: overdue plus losses. */
@Injectable({ providedIn: 'root' })
export class DriverDebtService {
  private readonly http = inject(HttpClient);

  /** `null` = a server from before this read: the page stays as it was. Any other failure is the page's to tell. */
  ofDriver(driverId: string): Observable<DriverDebtDto | null> {
    return this.http
      .get<DriverDebtDto>(`${environment.apiUrl}/drivers/${driverId}/debt`, { context: ownedErrors() })
      .pipe(catchError((err: unknown) => (isRouteMissing(err) ? of(null) : throwError(() => err))));
  }
}

/** The server answers an unknown route with 500, not 404: only the exception named in the message tells it apart. */
function isRouteMissing(err: unknown): boolean {
  if (!(err instanceof HttpErrorResponse)) return false;
  return err.status === 404 || (err.status === 500 && !!parseApiError(err).message?.includes('NoResourceFoundException'));
}
