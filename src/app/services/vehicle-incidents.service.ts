import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, switchMap, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { PagedResponse } from '../types/paged.types';
import {
  ChangeInsuranceStatusRequest,
  ChangeResolutionStatusRequest,
  CreateVehicleIncidentRequest,
  IncidentDocument,
  IncidentDocumentKind,
  IncidentDocumentUrl,
  UpdateVehicleIncidentRequest,
  VehicleIncident,
  VehicleIncidentFilters,
  VehicleIncidentListItem,
  VehicleIncidentSummary,
} from '../types/vehicle-incident.types';
import { TenantResetRegistry } from './tenant-reset.registry';

const BASE = `${environment.apiUrl}/vehicle-incidents`;

function listParams(filters: VehicleIncidentFilters): HttpParams {
  let params = new HttpParams();
  if (filters.vehicleId) params = params.set('vehicleId', filters.vehicleId);
  if (filters.driverId) params = params.set('driverId', filters.driverId);
  if (filters.rentalId) params = params.set('rentalId', filters.rentalId);
  if (filters.incidentType) params = params.set('incidentType', filters.incidentType);
  if (filters.resolutionStatus) {
    params = params.set('resolutionStatus', filters.resolutionStatus);
  }
  if (filters.insuranceStatus) params = params.set('insuranceStatus', filters.insuranceStatus);
  if (filters.from) params = params.set('from', filters.from);
  if (filters.to) params = params.set('to', filters.to);
  if (filters.sort) params = params.set('sort', filters.sort);
  if (filters.page !== undefined) params = params.set('page', String(filters.page));
  if (filters.size !== undefined) params = params.set('size', String(filters.size));
  return params;
}

/**
 * Sinistros da frota. Mesmo desenho de cache em signals de `FinesService` /
 * `InsurancesService`: a listagem consolidada escreve nos signals privados,
 * expostos readonly para as telas.
 *
 * As DUAS transições de estado ficam em métodos próprios porque o backend as
 * separa de propósito — nem o POST nem o PUT aceitam status. Reproduza essa
 * separação aqui: um `update()` que mandasse status voltaria a existir como
 * atalho e a máquina de estados existiria só no papel.
 */
@Injectable({ providedIn: 'root' })
export class VehicleIncidentsService {
  private readonly http = inject(HttpClient);

  private readonly _items = signal<VehicleIncidentListItem[]>([]);
  private readonly _page = signal(0);
  private readonly _size = signal(20);
  private readonly _total = signal(0);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly items = this._items.asReadonly();
  readonly page = this._page.asReadonly();
  readonly size = this._size.asReadonly();
  readonly total = this._total.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();

  constructor() {
    // Troca de empresa e fim de sessao zeram este cache (FIX-0272).
    inject(TenantResetRegistry).register(() => this.reset());
  }

  /**
   * Zera o cache. Obrigatório em toda troca de contexto: o serviço é
   * `providedIn: 'root'` e sobrevive ao `sessionStorage.clear()`, então sem
   * isso o próximo usuário da MESMA aba veria os sinistros do anterior.
   */
  reset(): void {
    this._items.set([]);
    this._page.set(0);
    this._size.set(20);
    this._total.set(0);
    this._loading.set(false);
    this._error.set(null);
  }

  /**
   * Listagem consolidada cross-veículos. `resolutionStatus=ACTIVE` é o atalho
   * do backend para OPEN + IN_REPAIR — uma chamada só, que é o que o celular
   * precisa.
   */
  list(filters: VehicleIncidentFilters = {}): Observable<PagedResponse<VehicleIncidentListItem>> {
    this._loading.set(true);
    this._error.set(null);

    return this.http.get<PagedResponse<VehicleIncidentListItem>>(BASE, { params: listParams(filters) }).pipe(
      tap((res) => {
        this._items.set(res.content ?? []);
        this._page.set(res.page ?? 0);
        this._size.set(res.size ?? 20);
        this._total.set(res.total ?? 0);
      }),
      catchError((err: HttpErrorResponse) => {
        this._error.set('Não foi possível carregar os sinistros.');
        return throwError(() => err);
      }),
      finalize(() => this._loading.set(false)),
    );
  }

  /** Uma página que não escreve no estado da lista: os números do topo. */
  query(filters: VehicleIncidentFilters, context?: HttpContext): Observable<PagedResponse<VehicleIncidentListItem>> {
    return this.http.get<PagedResponse<VehicleIncidentListItem>>(BASE, { params: listParams(filters), context });
  }

  /** Os números da empresa inteira (`GET /vehicle-incidents/summary`). Sem filtro por veículo. */
  summary(context?: HttpContext): Observable<VehicleIncidentSummary> {
    return this.http.get<VehicleIncidentSummary>(`${BASE}/summary`, { context });
  }

  /**
   * O sinistro ABERTO mais recente do carro, com a descrição: é o que a página do carro em
   * status Sinistro mostra. Duas chamadas, porque a listagem não traz `description`.
   * Não passa pelo cache de `list()`: a lista de Sinistros não pode herdar este recorte.
   * Ordena pela CRIAÇÃO, não pela data do ocorrido: o registro que o encerramento acabou de
   * criar é o mais novo, mas um sinistro antigo pode ter ocorrido numa data posterior.
   * `null` quando não há nenhum aberto (o status pode ter vindo da troca manual).
   */
  latestOpenForVehicle(vehicleId: string): Observable<VehicleIncident | null> {
    const params = new HttpParams()
      .set('vehicleId', vehicleId)
      .set('resolutionStatus', 'OPEN')
      .set('sort', 'created_desc')
      .set('size', '1');
    return this.http.get<PagedResponse<VehicleIncidentListItem>>(BASE, { params }).pipe(
      switchMap((res) => {
        const first = res.content?.[0];
        return first ? this.getOne(first.id) : of(null);
      }),
    );
  }

  /** Detalhe. ÚNICO lugar de onde vêm os dados do terceiro envolvido (LGPD). */
  getOne(id: string, context?: HttpContext): Observable<VehicleIncident> {
    return this.http.get<VehicleIncident>(`${BASE}/${id}`, { context });
  }

  /** Nasce sempre OPEN / NOT_FILED — o corpo não carrega status. */
  create(payload: CreateVehicleIncidentRequest, context?: HttpContext): Observable<VehicleIncident> {
    return this.http.post<VehicleIncident>(BASE, payload, { context });
  }

  /** Só dados descritivos: sem status e sem troca de veículo. */
  update(id: string, payload: UpdateVehicleIncidentRequest, context?: HttpContext): Observable<VehicleIncident> {
    return this.http.put<VehicleIncident>(`${BASE}/${id}`, payload, { context });
  }

  remove(id: string, context?: HttpContext): Observable<void> {
    return this.http.delete(`${BASE}/${id}`, { responseType: 'text', context }).pipe(
      map(() => void 0),
      tap(() => this._items.update((list) => list.filter((i) => i.id !== id))),
    );
  }

  /**
   * Transição do ciclo OPERACIONAL (o veículo).
   *
   * 409 tem DOIS significados distintos e a tela precisa separá-los: com
   * `fieldErrors.status` é transição inválida; sem ele é a trava otimista —
   * alguém mudou o estado no meio. Ver `isOptimisticLockConflict`.
   */
  changeResolutionStatus(
    id: string,
    payload: ChangeResolutionStatusRequest,
    context?: HttpContext,
  ): Observable<VehicleIncident> {
    return this.http.patch<VehicleIncident>(`${BASE}/${id}/resolution-status`, payload, { context });
  }

  /** Transição do ciclo do PROCESSO (a seguradora). Mesmo contrato de 409. */
  changeInsuranceStatus(
    id: string,
    payload: ChangeInsuranceStatusRequest,
    context?: HttpContext,
  ): Observable<VehicleIncident> {
    return this.http.patch<VehicleIncident>(`${BASE}/${id}/insurance-status`, payload, { context });
  }

  // ------------------------------------------------------------------ anexos

  listDocuments(incidentId: string): Observable<IncidentDocument[]> {
    return this.http.get<IncidentDocument[]>(`${BASE}/${incidentId}/documents`);
  }

  /**
   * Anexa um arquivo (multipart: `file` + `kind`). Sem `reportProgress` DE
   * PROPÓSITO: o app usa `withFetch()` e o `FetchBackend` nunca emite
   * `UploadProgress` — pedir progresso só produziria uma barra falsa. A UI
   * mostra estado indeterminado com cancelamento real.
   */
  uploadDocument(
    incidentId: string,
    kind: IncidentDocumentKind,
    file: File,
    context?: HttpContext,
  ): Observable<IncidentDocument> {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    return this.http.post<IncidentDocument>(`${BASE}/${incidentId}/documents`, form, { context });
  }

  /** URL assinada de TTL curto — o bucket é privado, o path nunca sai do backend. */
  documentSignedUrl(incidentId: string, documentId: string): Observable<IncidentDocumentUrl> {
    return this.http.get<IncidentDocumentUrl>(
      `${BASE}/${incidentId}/documents/${documentId}/signed-url`,
    );
  }

  deleteDocument(incidentId: string, documentId: string, context?: HttpContext): Observable<void> {
    return this.http
      .delete(`${BASE}/${incidentId}/documents/${documentId}`, { responseType: 'text', context })
      .pipe(map(() => void 0));
  }
}
