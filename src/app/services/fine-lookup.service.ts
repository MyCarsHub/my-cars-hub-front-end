import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  FineLookupUsage,
  FineLookupVehicleStatus,
  FineManualLookupResult,
} from '../types/fine-lookup.types';
import {
  FineLookupHistoryPage,
  FineLookupStats,
  FineLookupStatsPeriod,
} from '../types/fine-lookup-stats.types';
import { OWNED_HTTP_ERRORS } from './http-errors.context';

const BASE = `${environment.apiUrl}/companies/current/fine-lookup`;

/**
 * Busca de multas (FEAT-0595): uso do mês, busca de um carro e o "Buscar agora".
 *
 * As leituras levam `OWNED_HTTP_ERRORS`: o cartão é dono do desfecho e some (ou esconde a
 * linha) quando a leitura falha, sem toast por cima da lista. O `POST` fica de fora: o dono
 * pediu a busca e espera a resposta; a folha reivindica o 400 para mostrar a frase certa.
 */
@Injectable({ providedIn: 'root' })
export class FineLookupService {
  private readonly http = inject(HttpClient);

  usage(): Observable<FineLookupUsage> {
    return this.http.get<FineLookupUsage>(`${BASE}/usage`, { context: owned() });
  }

  /** Números do Buscador no período (FEAT-0676): somados no servidor. */
  stats(period: FineLookupStatsPeriod): Observable<FineLookupStats> {
    return this.http.get<FineLookupStats>(`${BASE}/stats`, {
      params: new HttpParams().set('period', period),
      context: owned(),
    });
  }

  /** Últimas buscas, mais recente primeiro; `page` começa em 0. */
  history(page: number, size: number): Observable<FineLookupHistoryPage> {
    return this.http.get<FineLookupHistoryPage>(`${BASE}/history`, {
      params: new HttpParams().set('page', page).set('size', size),
      context: owned(),
    });
  }

  vehicle(vehicleId: string): Observable<FineLookupVehicleStatus> {
    return this.http.get<FineLookupVehicleStatus>(`${BASE}/vehicles/${encodeURIComponent(vehicleId)}`, {
      context: owned(),
    });
  }

  lookupNow(vehicleId: string): Observable<FineManualLookupResult> {
    return this.http.post<FineManualLookupResult>(
      `${BASE}/vehicles/${encodeURIComponent(vehicleId)}/lookup-now`,
      {},
    );
  }
}

function owned(): HttpContext {
  return new HttpContext().set(OWNED_HTTP_ERRORS, true);
}
