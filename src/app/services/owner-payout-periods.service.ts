import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of } from 'rxjs';

import { environment } from '../../environments/environment';
import { OwnerPayoutSummary, PayoutFrequency } from '../types/owner.types';
import { monthPeriodKeys, monthSummary } from '../utils/owner-month';
import {
  AttachmentUrl,
  MarkPeriodRequest,
  PeriodOwnerRow,
  PeriodStatement,
  PeriodSummary,
} from '../types/owner-period.types';

const API = environment.apiUrl;

/**
 * Repasse por período (`/v1/owner-payout-periods`, `/v1/owners/{id}/payout-periods`). O
 * dinheiro não passa pelo MyCarsHub: marcar só registra o Pix feito pelo banco.
 */
@Injectable({ providedIn: 'root' })
export class OwnerPayoutPeriodsService {
  private readonly http = inject(HttpClient);

  /**
   * O mês da lista de Proprietários: os períodos das frequências pedidas que terminam no mês,
   * somados por proprietário (`monthSummary`).
   */
  month(month: string, frequencies: readonly PayoutFrequency[], today: string): Observable<OwnerPayoutSummary> {
    const calls = frequencies.flatMap((f) => monthPeriodKeys(f, month, today).map((key) => this.summary(f, key)));
    if (calls.length === 0) return of(monthSummary(month, []));
    return forkJoin(calls).pipe(map((periods) => monthSummary(month, periods)));
  }

  /** Todos os proprietários de uma frequência num período; sem `period`, o corrente. */
  summary(frequency: PayoutFrequency, period: string | null): Observable<PeriodSummary> {
    let params = new HttpParams().set('frequency', frequency);
    if (period) params = params.set('period', period);
    return this.http.get<PeriodSummary>(`${API}/owner-payout-periods`, { params });
  }

  /** Períodos do proprietário, do corrente para trás. */
  periods(ownerId: string, limit: number): Observable<PeriodOwnerRow[]> {
    return this.http.get<PeriodOwnerRow[]>(`${API}/owners/${ownerId}/payout-periods`, {
      params: new HttpParams().set('limit', String(limit)),
    });
  }

  statement(ownerId: string, period: string): Observable<PeriodStatement> {
    return this.http.get<PeriodStatement>(`${API}/owners/${ownerId}/payout-periods/${period}`);
  }

  mark(ownerId: string, period: string, body: MarkPeriodRequest): Observable<PeriodStatement> {
    return this.http.post<PeriodStatement>(
      `${API}/owners/${ownerId}/payout-periods/${period}/mark`,
      body,
    );
  }

  unmark(ownerId: string, period: string): Observable<void> {
    return this.http
      .delete(`${API}/owners/${ownerId}/payout-periods/${period}/mark`, { responseType: 'text' })
      .pipe(map(() => void 0));
  }

  /** Comprovante Pix do período já marcado (imagem ou PDF). */
  uploadReceipt(ownerId: string, period: string, file: File): Observable<PeriodStatement> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<PeriodStatement>(
      `${API}/owners/${ownerId}/payout-periods/${period}/receipt`,
      form,
    );
  }

  receiptUrl(ownerId: string, period: string): Observable<AttachmentUrl> {
    return this.http.get<AttachmentUrl>(
      `${API}/owners/${ownerId}/payout-periods/${period}/receipt-url`,
    );
  }
}
