import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

/**
 * Contrato do "Buscar agora em lote" (canvas "Buscar agora em lote (15/12)"). O backend está
 * sendo feito em paralelo: TODO nome do contrato (caminho, campos, código do 400) mora neste
 * arquivo, para que a troca de um nome mexa só aqui.
 */
export const FINE_LOOKUP_BATCH_PATH = '/fines/lookup/manual/batch';

/** 400 do POST: o lote passa do limite do mês; `fits` diz quantos carros ainda cabem. */
export const FINES_LOOKUP_BATCH_OVER_BUDGET = 'FINES_LOOKUP_BATCH_OVER_BUDGET';

export type FineLookupBatchItemStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED';

export interface FineLookupBatchItem {
  readonly vehicleId: string;
  readonly status: FineLookupBatchItemStatus;
  /** Multas novas que a busca deste carro trouxe (só em `DONE`). */
  readonly newFines: number;
  /** A busca respondeu e entra na fatura (falha não cobra). */
  readonly charged: boolean;
}

export interface FineLookupBatchStatus {
  readonly items: readonly FineLookupBatchItem[];
}

export interface FineLookupBatchStarted {
  readonly batchId: string;
}

const BASE = `${environment.apiUrl}${FINE_LOOKUP_BATCH_PATH}`;

@Injectable({ providedIn: 'root' })
export class FineLookupBatchService {
  private readonly http = inject(HttpClient);

  start(vehicleIds: readonly string[]): Observable<FineLookupBatchStarted> {
    return this.http.post<FineLookupBatchStarted>(BASE, { vehicleIds });
  }

  status(batchId: string): Observable<FineLookupBatchStatus> {
    return this.http.get<FineLookupBatchStatus>(`${BASE}/${encodeURIComponent(batchId)}`);
  }
}

/** Quantos carros cabem, quando o erro é o 400 de lote acima do limite; senão `null`. */
export function batchOverBudgetFits(err: unknown): number | null {
  if (!(err instanceof HttpErrorResponse) || err.status !== 400) return null;
  const body: unknown = err.error;
  if (!body || typeof body !== 'object') return null;
  const rec = body as Record<string, unknown>;
  if (rec['code'] !== FINES_LOOKUP_BATCH_OVER_BUDGET) return null;
  const fits = rec['fits'];
  return typeof fits === 'number' && Number.isFinite(fits) ? Math.max(0, Math.floor(fits)) : 0;
}

/** Fim de um item: não volta mais para a fila. */
export function isBatchItemSettled(status: FineLookupBatchItemStatus): boolean {
  return status === 'DONE' || status === 'FAILED';
}
