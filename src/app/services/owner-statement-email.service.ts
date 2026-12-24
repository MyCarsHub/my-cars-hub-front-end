import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';
import {
  OwnerStatementEmailOwner,
  OwnerStatementEmailSettings,
  StatementEmailSend,
} from '../types/owner-statement-email.types';
import { OWNED_HTTP_ERRORS } from './http-errors.context';

const API = environment.apiUrl;

/**
 * Prestação de contas por e-mail (`OwnerStatementEmailController`). As leituras levam
 * `OWNED_HTTP_ERRORS`: o cartão é dono do desfecho e some em silêncio se a leitura falha,
 * sem toast por cima da tela. O envio também leva: sem resposta, o e-mail pode ter chegado, e só a
 * tela diz isso. As outras escritas ficam de fora: o erro chega à tela, que o reivindica.
 */
@Injectable({ providedIn: 'root' })
export class OwnerStatementEmailService {
  private readonly http = inject(HttpClient);
  private readonly owned = { context: new HttpContext().set(OWNED_HTTP_ERRORS, true) };

  settings(): Observable<OwnerStatementEmailSettings> {
    return this.http.get<OwnerStatementEmailSettings>(
      `${API}/companies/current/owner-statement-email-settings`,
      this.owned,
    );
  }

  updateSettings(enabled: boolean): Observable<OwnerStatementEmailSettings> {
    return this.http.put<OwnerStatementEmailSettings>(
      `${API}/companies/current/owner-statement-email-settings`,
      { enabled },
    );
  }

  owner(ownerId: string): Observable<OwnerStatementEmailOwner> {
    return this.http.get<OwnerStatementEmailOwner>(
      `${API}/owners/${ownerId}/statement-email`,
      this.owned,
    );
  }

  updateOptOut(ownerId: string, optedOut: boolean): Observable<OwnerStatementEmailOwner> {
    return this.http.put<OwnerStatementEmailOwner>(
      `${API}/owners/${ownerId}/statement-email/opt-out`,
      { optedOut },
    );
  }

  /** A situação do envio do período (quando saiu e quantas vezes), sem o endereço. */
  status(ownerId: string, period: string): Observable<StatementEmailSend> {
    return this.http.get<StatementEmailSend>(
      `${API}/owners/${ownerId}/payout-periods/${period}/statement-email`,
    );
  }

  /** Envia (ou reenvia) o extrato de um período encerrado. 429 quando pedido há pouco. */
  send(ownerId: string, period: string): Observable<StatementEmailSend> {
    return this.http.post<StatementEmailSend>(
      `${API}/owners/${ownerId}/payout-periods/${period}/statement-email`,
      null,
      this.owned,
    );
  }
}
