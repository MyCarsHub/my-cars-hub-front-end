import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import {
  AdminActionRequest,
  AdminCancelChargeRequest,
  AdminCancelChargeResult,
  AdminReceivedOutsideRequest,
  AdminChargeActionResult,
  AdminChargeFilters,
  AdminChargeSort,
  AdminChargesPage,
  AdminChargesQuery,
  AdminRetryableCharges,
  AsaasComparison,
  AsaasCustomerSyncResult,
  DriverNameCorrectionResult,
} from '../../../types/admin-charges.types';

/**
 * Cobranças do admin: a lista do P0 e as ações do
 * P1 — comparar com o Asaas, recebida por fora, tentar de novo (só FAILED no
 * prazo; o backend recusa a vencida com 409), corrigir nome do motorista e
 * atualizar o cliente no Asaas. Nenhuma ação re-data cobrança.
 */
@Injectable({ providedIn: 'root' })
export class AdminChargesService {
  private readonly http = inject(HttpClient);

  /** A lista paginada, com os filtros e a ordem da barra (vazio não vai na URL). */
  list(query: AdminChargesQuery): Observable<AdminChargesPage> {
    let params = filterParams(query, query.includeInternal)
      .set('tab', query.tab)
      .set('page', String(query.page ?? 0))
      .set('size', String(query.size ?? 20));
    if (query.sort) params = params.set('sort', query.sort);
    return this.http.get<AdminChargesPage>(`${environment.apiUrl}/admin/charges`, { params });
  }

  /**
   * Todas as que podem tentar de novo com estes filtros, em todas as páginas (o servidor limita
   * a quantidade de itens; `total` conta todas). Alimenta "Selecionar todas que podem".
   */
  retryable(
    filters: AdminChargeFilters,
    includeInternal: boolean,
    sort: AdminChargeSort | null = null,
  ): Observable<AdminRetryableCharges> {
    // A mesma ordem da lista: acima do teto, "as primeiras N" são as que o admin está vendo.
    let params = filterParams(filters, includeInternal);
    if (sort) params = params.set('sort', sort);
    return this.http.get<AdminRetryableCharges>(`${environment.apiUrl}/admin/charges/retryable`, { params });
  }

  compareWithAsaas(chargeId: string): Observable<AsaasComparison> {
    return this.http.post<AsaasComparison>(
      `${environment.apiUrl}/admin/charges/${chargeId}/asaas-comparison`,
      {},
    );
  }

  markReceivedOutside(chargeId: string, body: AdminReceivedOutsideRequest): Observable<AdminChargeActionResult> {
    return this.http.post<AdminChargeActionResult>(
      `${environment.apiUrl}/admin/charges/${chargeId}/received-outside`,
      body,
    );
  }

  retry(chargeId: string, body: AdminActionRequest): Observable<AdminChargeActionResult> {
    return this.http.post<AdminChargeActionResult>(
      `${environment.apiUrl}/admin/charges/${chargeId}/retry`,
      body,
    );
  }

  /**
   * "Tentar de novo" de uma cobrança dentro do lote: a mesma chamada, mas a tela é dona do erro
   * (o resultado vai no chip da linha, sem um aviso solto por cobrança que falhou).
   */
  retryInBatch(chargeId: string, body: AdminActionRequest): Observable<AdminChargeActionResult> {
    return this.http.post<AdminChargeActionResult>(
      `${environment.apiUrl}/admin/charges/${chargeId}/retry`,
      body,
      { context: new HttpContext().set(OWNED_HTTP_ERRORS, true) },
    );
  }

  /** FEAT-0553: cancela/exclui UMA cobrança (só Dono), inclusive vencida. Sem atualização otimista. */
  cancelCharge(chargeId: string, body: AdminCancelChargeRequest): Observable<AdminCancelChargeResult> {
    return this.http.post<AdminCancelChargeResult>(
      `${environment.apiUrl}/admin/charges/${chargeId}/cancel`,
      body,
    );
  }

  correctDriverName(
    driverId: string,
    body: AdminActionRequest & { name: string },
  ): Observable<DriverNameCorrectionResult> {
    return this.http.put<DriverNameCorrectionResult>(
      `${environment.apiUrl}/admin/drivers/${driverId}/name`,
      body,
    );
  }

  syncDriverAsaasCustomer(driverId: string, body: AdminActionRequest): Observable<AsaasCustomerSyncResult> {
    return this.http.post<AsaasCustomerSyncResult>(
      `${environment.apiUrl}/admin/drivers/${driverId}/asaas-customer-sync`,
      body,
    );
  }
}

/** Só os filtros preenchidos entram na URL. */
function filterParams(filters: AdminChargeFilters, includeInternal: boolean): HttpParams {
  let params = new HttpParams().set('includeInternal', String(includeInternal));
  const entries: [keyof AdminChargeFilters, string | null | undefined][] = [
    ['q', filters.q?.trim()],
    ['status', filters.status],
    ['kind', filters.kind],
    ['companyId', filters.companyId],
    ['dueFrom', filters.dueFrom],
    ['dueTo', filters.dueTo],
  ];
  for (const [key, value] of entries) {
    if (value) params = params.set(key, value);
  }
  return params;
}
