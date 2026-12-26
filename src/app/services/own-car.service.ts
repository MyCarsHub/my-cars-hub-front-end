import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, tap } from 'rxjs';

import { environment } from '../../environments/environment';
import type { OwnCar, OwnCarBody } from '../types/own-car.types';
import { ownedErrors } from './http-errors.context';
import { TenantResetRegistry } from './tenant-reset.registry';

const OWN_CAR = `${environment.apiUrl}/driver/vehicle`;

/** `/v1/driver/vehicle`: the space comes from the token, and there is at most one car in it. */
@Injectable({ providedIn: 'root' })
export class OwnCarService {
  private readonly http = inject(HttpClient);
  private readonly known = signal<OwnCar | null | undefined>(undefined);

  /** The last car the server sent: `null` = none registered, `undefined` = not read yet. */
  readonly car = this.known.asReadonly();

  constructor() {
    inject(TenantResetRegistry).register(() => this.known.set(undefined));
  }

  /** `null` while he has not registered one (the server answers 204). */
  get(): Observable<OwnCar | null> {
    return this.http.get<OwnCar | null>(OWN_CAR, { context: ownedErrors() }).pipe(
      map((car) => car ?? null),
      tap((car) => this.known.set(car)),
    );
  }

  create(body: OwnCarBody): Observable<OwnCar> {
    return this.http.post<OwnCar>(OWN_CAR, body).pipe(tap((car) => this.known.set(car)));
  }

  update(id: string, body: OwnCarBody): Observable<OwnCar> {
    return this.http
      .put<OwnCar>(`${OWN_CAR}/${id}`, body)
      .pipe(tap((car) => this.known.set(car)));
  }
}
