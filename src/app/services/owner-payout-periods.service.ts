import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';
import { OwnerPayoutRow, OwnerPayoutSummary, PayoutFrequency } from '../types/owner.types';
import {
  AttachmentUrl,
  MarkPeriodRequest,
  PayoutDue,
  PayoutReminderSettings,
  PeriodOwnerRow,
  PeriodStatement,
  PeriodSummary,
} from '../types/owner-period.types';
import { ownedErrors } from './http-errors.context';

const API = environment.apiUrl;
const REMINDER = `${API}/companies/current/owner-payout-reminder-settings`;

/**
 * Repasse por período (`/v1/owner-payout-periods`, `/v1/owners/{id}/payout-periods`). O
 * dinheiro não passa pelo MyCarsHub: marcar só registra o Pix feito pelo banco.
 */
@Injectable({ providedIn: 'root' })
export class OwnerPayoutPeriodsService {
  private readonly http = inject(HttpClient);

  /**
   * O mês da lista de Proprietários (`/v1/owner-payouts`): cada proprietário com o total, o
   * que falta repassar e os períodos do mês, já contados pelo back. A tela não soma.
   */
  month(month: string): Observable<OwnerPayoutSummary> {
    return this.http.get<OwnerPayoutSummary>(`${API}/owner-payouts`, {
      params: new HttpParams().set('month', month),
    });
  }

  /** Os meses do proprietário (até 12, do corrente para trás), cada um com os períodos dele. */
  history(ownerId: string): Observable<OwnerPayoutRow[]> {
    return this.http.get<OwnerPayoutRow[]>(`${API}/owners/${ownerId}/payouts`);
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
      { context: ownedErrors() },
    );
  }

  /** O que chegou num período repassado antes de terminar; `expectedTotalCents` é a diferença vista. */
  settle(ownerId: string, period: string, body: MarkPeriodRequest): Observable<PeriodStatement> {
    return this.http.post<PeriodStatement>(this.complementUrl(ownerId, period), body, { context: ownedErrors() });
  }

  /** Desfaz o último complemento; o repasse do período continua marcado. */
  undoComplement(ownerId: string, period: string): Observable<PeriodStatement> {
    return this.http.delete<PeriodStatement>(this.complementUrl(ownerId, period), { context: ownedErrors() });
  }

  unmark(ownerId: string, period: string): Observable<void> {
    return this.http
      .delete(`${API}/owners/${ownerId}/payout-periods/${period}/mark`, { responseType: 'text', context: ownedErrors() })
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

  /**
   * Os repasses cujo dia de lembrete já chegou, de todos os ritmos (vêm em qualquer um deles). Só um
   * enfeite da lista: a falha é de quem pede. Num back anterior o campo não existe.
   */
  due(): Observable<readonly PayoutDue[]> {
    return this.http
      .get<PeriodSummary>(`${API}/owner-payout-periods`, {
        params: new HttpParams().set('frequency', 'MONTHLY'),
        context: ownedErrors(),
      })
      .pipe(map((s) => s.due ?? []));
  }

  /** Lembrete de repasse; a tela é dona da falha (num back anterior a rota não existe). */
  reminder(): Observable<PayoutReminderSettings> {
    return this.http.get<PayoutReminderSettings>(REMINDER, { context: ownedErrors() });
  }

  saveReminder(settings: PayoutReminderSettings): Observable<PayoutReminderSettings> {
    return this.http.put<PayoutReminderSettings>(REMINDER, settings, { context: ownedErrors() });
  }

  private complementUrl(ownerId: string, period: string): string {
    return `${API}/owners/${ownerId}/payout-periods/${period}/complement`;
  }

  receiptUrl(ownerId: string, period: string): Observable<AttachmentUrl> {
    return this.http.get<AttachmentUrl>(
      `${API}/owners/${ownerId}/payout-periods/${period}/receipt-url`,
    );
  }
}
