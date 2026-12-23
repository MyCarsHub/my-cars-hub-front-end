import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import { PeriodStatement } from '../types/owner-period.types';
import {
  CarSince,
  CarSincePreview,
  EditPayoutRequest,
  PayoutDates,
  PayoutDatesPreview,
  PayoutDays,
  PayoutDetails,
} from '../types/owner-payout-edit.types';

/**
 * Edição do repasse: datas do período, desde quando cada carro conta e o repasse já marcado.
 * Todo total vem daqui: a tela mostra a prévia do back, nunca faz a conta.
 */
@Injectable({ providedIn: 'root' })
export class OwnerPayoutEditService {
  private readonly http = inject(HttpClient);

  details(ownerId: string, period: string): Observable<PayoutDetails> {
    return this.http.get<PayoutDetails>(`${this.period(ownerId, period)}/details`);
  }

  /** Dias já repassados e dias em que entrou aluguel (intervalo de até 400 dias). */
  days(ownerId: string, from: string, to: string): Observable<PayoutDays> {
    return this.http.get<PayoutDays>(`${this.owner(ownerId)}/payout-days`, {
      params: new HttpParams().set('from', from).set('to', to),
    });
  }

  previewDates(ownerId: string, period: string, dates: PayoutDates): Observable<PayoutDatesPreview> {
    return this.http.get<PayoutDatesPreview>(`${this.period(ownerId, period)}/dates/preview`, {
      params: new HttpParams().set('start', dates.start).set('end', dates.end),
    });
  }

  /** Mudar o início muda a chave: siga com `period.key` da resposta. */
  saveDates(ownerId: string, period: string, dates: PayoutDates): Observable<PeriodStatement> {
    return this.http.put<PeriodStatement>(`${this.period(ownerId, period)}/dates`, dates);
  }

  /** Corrige o repasse já marcado, sem desfazer. */
  editPaid(ownerId: string, period: string, body: EditPayoutRequest): Observable<PeriodStatement> {
    return this.http.put<PeriodStatement>(`${this.period(ownerId, period)}/mark`, body);
  }

  carsSince(ownerId: string): Observable<CarSince[]> {
    return this.http.get<CarSince[]>(`${this.owner(ownerId)}/cars-since`);
  }

  /** `since` nulo = desde o início; `period` nulo = o período de hoje. */
  previewCarSince(
    ownerId: string,
    vehicleId: string,
    since: string | null,
    period: string | null,
  ): Observable<CarSincePreview> {
    let params = new HttpParams();
    if (since) params = params.set('since', since);
    if (period) params = params.set('period', period);
    return this.http.get<CarSincePreview>(`${this.owner(ownerId)}/cars-since/${vehicleId}/preview`, {
      params,
    });
  }

  saveCarSince(ownerId: string, vehicleId: string, since: string | null): Observable<CarSince> {
    return this.http.put<CarSince>(
      `${this.owner(ownerId)}/cars-since/${vehicleId}`,
      since ? { since } : { fromBeginning: true },
    );
  }

  private owner(ownerId: string): string {
    return `${environment.apiUrl}/owners/${ownerId}`;
  }

  private period(ownerId: string, period: string): string {
    return `${this.owner(ownerId)}/payout-periods/${period}`;
  }
}
