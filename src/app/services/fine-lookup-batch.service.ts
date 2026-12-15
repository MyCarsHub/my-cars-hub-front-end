import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  FINES_LOOKUP_IN_PROGRESS,
  FINES_LOOKUP_PENDING,
  FINES_MANUAL_CAP_REACHED,
  FINES_MANUAL_UNAVAILABLE,
  FINES_MANUAL_VEHICLE_LIMIT,
  FINES_VEHICLE_NOT_QUERYABLE,
} from '../types/fine-lookup.types';

/**
 * Contrato do "Buscar agora em lote" (canvas "Buscar agora em lote (15/12)";
 * `FineLookupBatchController`). TODO nome do contrato (caminho, campos, códigos do 400) mora
 * neste arquivo, para que a troca de um nome mexa só aqui.
 */
export const FINE_LOOKUP_BATCH_PATH = '/companies/current/fine-lookup/lookup-now/batch';

/** Quantos carros um lote aceita (`FineLookupBatchRequestDto`). */
export const FINE_LOOKUP_BATCH_MAX = 100;

/** 400: o lote passa do teto do mês; `fits` diz quantos cabem. */
export const FINES_LOOKUP_BATCH_OVER_BUDGET = 'FINES_LOOKUP_BATCH_OVER_BUDGET';
/** 400: algum carro não pode buscar agora; `vehicles` traz cada um com o código do motivo. */
export const FINES_LOOKUP_BATCH_VEHICLES_BLOCKED = 'FINES_LOOKUP_BATCH_VEHICLES_BLOCKED';
/** 400: pedido inválido (lista vazia, repetida, mais de 100). */
export const FINES_LOOKUP_BATCH_INVALID = 'FINES_LOOKUP_BATCH_INVALID';
const FINES_VEHICLE_NOT_FOUND = 'FINES_VEHICLE_NOT_FOUND';
/** 400, só no "Ver como" do admin: a plataforma bateu no teto de buscas do mês; `fits`. */
export const FINES_PLATFORM_MONTH_LIMIT = 'FINES_PLATFORM_MONTH_LIMIT';
/** 400, só no "Ver como" do admin: a sessão de suporte bateu no limite dela; `fits`. */
export const FINES_PLATFORM_SESSION_LIMIT = 'FINES_PLATFORM_SESSION_LIMIT';
/** Código de carro (dentro de `VEHICLES_BLOCKED`): o carro foi buscado há pouco. */
export const FINES_LOOKUP_RECENT = 'FINES_LOOKUP_RECENT';

export type FineLookupBatchItemStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED';
export type FineLookupPayer = 'COMPANY' | 'PLATFORM';

export interface FineLookupBatchItem {
  readonly vehicleId: string;
  readonly status: FineLookupBatchItemStatus;
  /** Multas novas que a busca deste carro trouxe (só em `DONE`). */
  readonly newFines: number;
  /** A empresa pagou esta busca (nunca em `FAILED`, nunca quando a plataforma paga). */
  readonly charged: boolean;
  readonly failureCode: string | null;
}

/** Estado do lote (`FineLookupBatchDto`): a resposta do POST (202) e do GET. */
export interface FineLookupBatchStatus {
  readonly batchId: string;
  readonly paidBy: FineLookupPayer;
  /** O mesmo pedido chegou de novo: este é o lote que já existia. */
  readonly replayed: boolean;
  /** Nenhum item `QUEUED` ou `RUNNING`. */
  readonly finished: boolean;
  readonly total: number;
  readonly queued: number;
  readonly running: number;
  readonly done: number;
  readonly failed: number;
  readonly newFines: number;
  readonly chargedCents: number;
  readonly items: readonly FineLookupBatchItem[];
}

export interface FineLookupBatchBlockedVehicle {
  readonly vehicleId: string;
  readonly code: string;
}

/** O 400 do POST, já lido. */
export type FineLookupBatchRejection =
  | { readonly kind: 'over'; readonly fits: number }
  | { readonly kind: 'blocked'; readonly vehicles: readonly FineLookupBatchBlockedVehicle[] }
  | { readonly kind: 'platform'; readonly scope: 'month' | 'session'; readonly fits: number }
  | { readonly kind: 'invalid' };

const BASE = `${environment.apiUrl}${FINE_LOOKUP_BATCH_PATH}`;

@Injectable({ providedIn: 'root' })
export class FineLookupBatchService {
  private readonly http = inject(HttpClient);

  start(vehicleIds: readonly string[]): Observable<FineLookupBatchStatus> {
    return this.http.post<FineLookupBatchStatus>(BASE, { vehicleIds });
  }

  status(batchId: string): Observable<FineLookupBatchStatus> {
    return this.http.get<FineLookupBatchStatus>(`${BASE}/${encodeURIComponent(batchId)}`);
  }
}

/** Lê o 400 de lote recusado; qualquer outro erro dá `null`. */
export function batchRejection(err: unknown): FineLookupBatchRejection | null {
  if (!(err instanceof HttpErrorResponse) || err.status !== 400) return null;
  const body: unknown = err.error;
  if (!body || typeof body !== 'object') return null;
  const rec = body as Record<string, unknown>;
  switch (rec['code']) {
    case FINES_LOOKUP_BATCH_OVER_BUDGET:
      return { kind: 'over', fits: fitsOf(rec) };
    case FINES_PLATFORM_MONTH_LIMIT:
      return { kind: 'platform', scope: 'month', fits: fitsOf(rec) };
    case FINES_PLATFORM_SESSION_LIMIT:
      return { kind: 'platform', scope: 'session', fits: fitsOf(rec) };
    case FINES_LOOKUP_BATCH_VEHICLES_BLOCKED:
      return { kind: 'blocked', vehicles: blockedVehicles(rec['vehicles']) };
    case FINES_LOOKUP_BATCH_INVALID:
      return { kind: 'invalid' };
    default:
      return null;
  }
}

function fitsOf(rec: Record<string, unknown>): number {
  const fits = rec['fits'];
  return typeof fits === 'number' && Number.isFinite(fits) ? Math.max(0, Math.floor(fits)) : 0;
}

/** O GET de um lote guardado que o servidor já não conhece. */
export function isBatchNotFound(err: unknown): boolean {
  return err instanceof HttpErrorResponse && err.status === 404;
}

/** O motivo curto de um carro recusado pelo servidor, para a folha de seleção. */
export function blockedReason(code: string): string {
  switch (code) {
    case FINES_VEHICLE_NOT_QUERYABLE:
      return 'Sem RENAVAM';
    case FINES_MANUAL_VEHICLE_LIMIT:
      return 'Já buscou 5 vezes este mês';
    case FINES_LOOKUP_PENDING:
    case FINES_LOOKUP_IN_PROGRESS:
      return 'Já está buscando agora';
    case FINES_VEHICLE_NOT_FOUND:
      return 'Carro não encontrado';
    case FINES_LOOKUP_RECENT:
      return 'Buscado há pouco';
    case FINES_MANUAL_CAP_REACHED:
    case FINES_MANUAL_UNAVAILABLE:
    default:
      return 'Não pode buscar agora';
  }
}

function blockedVehicles(raw: unknown): FineLookupBatchBlockedVehicle[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((v: unknown) => {
    if (!v || typeof v !== 'object') return [];
    const r = v as Record<string, unknown>;
    return typeof r['vehicleId'] === 'string'
      ? [{ vehicleId: r['vehicleId'], code: typeof r['code'] === 'string' ? r['code'] : '' }]
      : [];
  });
}

/** Fim de um item: não volta mais para a fila. */
export function isBatchItemSettled(status: FineLookupBatchItemStatus): boolean {
  return status === 'DONE' || status === 'FAILED';
}
