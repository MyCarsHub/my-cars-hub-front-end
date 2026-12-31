import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import type { DriverPlan, DriverPlanAddress, SavedPlanAddress } from '../types/driver-plan.types';
import { ownedErrors } from './http-errors.context';

const PLAN = `${environment.apiUrl}/driver/plan`;

/** `/v1/driver/plan`. The page tells every failure in its own words, so no answer here has a toast. */
@Injectable({ providedIn: 'root' })
export class DriverPlanService {
  private readonly http = inject(HttpClient);

  get(): Observable<DriverPlan> {
    return this.http.get<DriverPlan>(PLAN, { context: ownedErrors() });
  }

  /** The days with no card: nothing is charged, now or at the end. */
  startTrial(): Observable<DriverPlan> {
    return this.http.post<DriverPlan>(`${PLAN}/trial`, null, { context: ownedErrors() });
  }

  /** Address of the payment page, hosted by Stripe. */
  checkout(address: DriverPlanAddress | null): Observable<string> {
    return this.http
      .post<{ redirectUrl: string }>(`${PLAN}/checkout`, address ? { address } : null, {
        context: ownedErrors(),
      })
      .pipe(map(({ redirectUrl }) => redirectUrl));
  }

  /** The address of the service invoice. Every field is null while he has not given one. */
  address(): Observable<SavedPlanAddress> {
    return this.http.get<SavedPlanAddress>(`${PLAN}/address`, { context: ownedErrors() });
  }

  /** The whole address, always: what comes null is erased. Answers with what was saved. */
  changeAddress(address: DriverPlanAddress): Observable<SavedPlanAddress> {
    return this.http.put<SavedPlanAddress>(`${PLAN}/address`, address, { context: ownedErrors() });
  }

  cancel(): Observable<DriverPlan> {
    return this.http.post<DriverPlan>(`${PLAN}/cancel`, null, { context: ownedErrors() });
  }

  reactivate(): Observable<DriverPlan> {
    return this.http.post<DriverPlan>(`${PLAN}/reactivate`, null, { context: ownedErrors() });
  }

  cardPage(): Observable<string> {
    return this.http
      .post<{ url: string }>(`${PLAN}/card-update-session`, null, { context: ownedErrors() })
      .pipe(map(({ url }) => url));
  }

  /** `UPDATED`, `ALREADY_IN_SYNC` or `NO_CUSTOMER_DEFAULT` (he saved no card there). */
  cardUpdated(): Observable<string> {
    return this.http
      .post<{ outcome: string }>(`${PLAN}/card-updated`, null, { context: ownedErrors() })
      .pipe(map(({ outcome }) => outcome));
  }
}
