import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';

import { environment } from '../../environments/environment';
import type { DriverDebtDto } from '../types/charge-resolution.types';
import { ownedErrors } from './http-errors.context';

/** What a driver still owes the company in rental charges: overdue plus losses. */
@Injectable({ providedIn: 'root' })
export class DriverDebtService {
  private readonly http = inject(HttpClient);

  /** `null` = a server from before this read: the page stays as it was. */
  ofDriver(driverId: string): Observable<DriverDebtDto | null> {
    return this.http
      .get<DriverDebtDto>(`${environment.apiUrl}/drivers/${driverId}/debt`, { context: ownedErrors() })
      .pipe(
        catchError((err: unknown) =>
          err instanceof HttpErrorResponse && err.status === 404 ? of(null) : throwError(() => err),
        ),
      );
  }
}
