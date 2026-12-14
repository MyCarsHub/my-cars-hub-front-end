import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import type {
  ExtraChargeAction,
  ExtraChargeAttention,
  ExtraChargeResolution,
} from '../../../types/admin-extra-charges.types';

const PATH: Record<ExtraChargeAction, string> = {
  ADOPT: 'adopt',
  WITHDRAW: 'withdraw',
  CANCEL: 'cancel',
};

/**
 * Extras de uso (admin): o que pede conferência e as três resoluções. Ler pede `ver`; resolver
 * pede `plataforma.operar`. Cada resolução relê o Stripe; o que não cabe volta 409 (a retirada
 * pode já ter apagado o item no Stripe antes de perder a corrida no livro).
 */
@Injectable({ providedIn: 'root' })
export class AdminExtrasService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/admin/billing/extra-charges`;

  attention(): Observable<ExtraChargeAttention> {
    return this.http.get<ExtraChargeAttention>(this.base);
  }

  resolve(id: string, action: ExtraChargeAction): Observable<ExtraChargeResolution> {
    return this.http.post<ExtraChargeResolution>(`${this.base}/${id}/${PATH[action]}`, {});
  }
}
