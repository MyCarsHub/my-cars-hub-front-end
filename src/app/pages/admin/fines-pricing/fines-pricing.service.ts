import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../../environments/environment';
import type {
  FineLookupPricing,
  FineLookupPricingChange,
  FineLookupPricingPreview,
  FineLookupPricingRequest,
  ProviderBalance,
  ProviderBalanceTopupPreview,
  ProviderBalanceTopupPreviewRequest,
  ProviderBalanceTopupRequest,
} from '../../../types/admin-fines-pricing.types';

const BASE = `${environment.apiUrl}/admin/finance`;

/**
 * Preço da busca de multas (FEAT-0684) e saldo da Direct Data (V199). Sem estado: a página guarda
 * as respostas. Ler pede `ver`; gravar pede `custo.gerir` (o servidor confere).
 */
@Injectable({ providedIn: 'root' })
export class FinesPricingService {
  private readonly http = inject(HttpClient);

  pricing(): Observable<FineLookupPricing> {
    return this.http.get<FineLookupPricing>(`${BASE}/fines-lookup-pricing`);
  }

  /** Agenda a mudança (vale depois do aviso de 30 dias) e devolve a tabela com `scheduled`. */
  save(body: FineLookupPricingRequest): Observable<FineLookupPricing> {
    return this.http.put<FineLookupPricing>(`${BASE}/fines-lookup-pricing`, body);
  }

  /** Prévia sem gravar: a conta é do servidor. */
  preview(body: FineLookupPricingRequest): Observable<FineLookupPricingPreview> {
    return this.http.post<FineLookupPricingPreview>(`${BASE}/fines-lookup-pricing/preview`, body);
  }

  history(limit = 50): Observable<FineLookupPricingChange[]> {
    return this.http.get<FineLookupPricingChange[]>(`${BASE}/fines-lookup-pricing/history`, {
      params: new HttpParams().set('limit', limit),
    });
  }

  balance(): Observable<ProviderBalance> {
    return this.http.get<ProviderBalance>(`${BASE}/directd-balance`);
  }

  topUp(body: ProviderBalanceTopupRequest): Observable<ProviderBalance> {
    return this.http.post<ProviderBalance>(`${BASE}/directd-balance/topups`, body);
  }

  /** Simula a recarga sem gravar: saldo antes e depois, a conta é do servidor. */
  previewTopUp(body: ProviderBalanceTopupPreviewRequest): Observable<ProviderBalanceTopupPreview> {
    return this.http.post<ProviderBalanceTopupPreview>(
      `${BASE}/directd-balance/topups/preview`,
      body,
    );
  }
}
