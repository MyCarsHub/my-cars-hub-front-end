import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { OWNED_HTTP_ERRORS, SILENT_HTTP_ERRORS } from './http-errors.context';
import { PagedResponse } from '../types/paged.types';
import { GerenciaSummary } from '../types/gerencia-summary.types';
import { RentalListItemDto, RentalStatus } from '../types/rental.types';
import { VehiclePendencia } from '../types/vehicle-pendencia.types';
import {
  CreateFinancingRequest,
  CreateVehicleRequest,
  CreateVehicleSaleRequest,
  Financing,
  FinancingDetail,
  FinancingFilters,
  FinancingListItem,
  MarkPaidOffRequest,
  RefreshFipeRequest,
  UpdateVehicleRequest,
  Vehicle,
  VehicleDocument,
  VehicleDocumentKind,
  VehicleDocumentUrl,
  VehicleFilters,
  VehicleListItem,
  PlateLookupResult,
} from '../types/vehicle.types';
import { TenantResetRegistry } from './tenant-reset.registry';

const BASE = `${environment.apiUrl}/vehicles`;
const FLEET_FINANCINGS_BASE = `${environment.apiUrl}/financings`;

function listParams(filters: VehicleFilters): HttpParams {
  let params = new HttpParams();
  if (filters.q?.trim()) params = params.set('q', filters.q.trim());
  if (filters.type) params = params.set('type', filters.type);
  if (filters.status) params = params.set('status', filters.status);
  if (filters.sort) params = params.set('sort', filters.sort);
  if (filters.page !== undefined) params = params.set('page', String(filters.page));
  if (filters.size !== undefined) params = params.set('size', String(filters.size));
  if (filters.availableForRental) params = params.set('availableForRental', 'true');
  // Só manda quando pedido: ausência = listagem operacional (sem vendidos).
  if (filters.sold) params = params.set('sold', 'true');
  // Detran passo 1 — "Ver só esses". Ausente = sem recorte.
  if (filters.missingDetranData) params = params.set('missingDetranData', 'true');
  if (filters.includeCurrentRentalId)
    params = params.set('includeCurrentRentalId', filters.includeCurrentRentalId);
  // Par indivisível: o backend responde 400 se receber só uma das pontas.
  // Quem chama é responsável por mandar as duas ou nenhuma.
  if (filters.periodStart) params = params.set('periodStart', filters.periodStart);
  if (filters.periodEnd) params = params.set('periodEnd', filters.periodEnd);
  // Opt-in da miniatura (foto do veículo / frente da última vistoria aprovada):
  // cada foto é uma assinatura no storage, então só a tela de veículos pede.
  if (filters.includePhoto) params = params.set('includePhoto', 'true');
  return params;
}

@Injectable({ providedIn: 'root' })
export class VehiclesService {
  private readonly http = inject(HttpClient);

  private readonly _items = signal<VehicleListItem[]>([]);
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

  // Fleet-wide financings cache (separate keys from vehicle-scoped state above).
  private readonly _financings = signal<FinancingListItem[]>([]);
  private readonly _financingsPage = signal(0);
  private readonly _financingsSize = signal(20);
  private readonly _financingsTotal = signal(0);
  private readonly _financingsLoading = signal(false);
  private readonly _financingsError = signal<string | null>(null);

  readonly financings = this._financings.asReadonly();
  readonly financingsPage = this._financingsPage.asReadonly();
  readonly financingsSize = this._financingsSize.asReadonly();
  readonly financingsTotal = this._financingsTotal.asReadonly();
  readonly financingsLoading = this._financingsLoading.asReadonly();
  readonly financingsError = this._financingsError.asReadonly();

  constructor() {
    // Troca de empresa e fim de sessao zeram este cache (FIX-0272).
    inject(TenantResetRegistry).register(() => this.reset());
  }

  /**
   * Zera o cache para o estado inicial. Registrado no `TenantCachesService`:
   * o serviço é `providedIn: 'root'` e sobrevive tanto ao fim da sessão quanto
   * à TROCA DE EMPRESA, que não passa por `SessionService.clear()`. Sem isto a
   * empresa nova abre mostrando a frota e os financiamentos da anterior (FIX-0272).
   */
  reset(): void {
    this._items.set([]);
    this._page.set(0);
    this._size.set(20);
    this._total.set(0);
    this._loading.set(false);
    this._error.set(null);

    this._financings.set([]);
    this._financingsPage.set(0);
    this._financingsSize.set(20);
    this._financingsTotal.set(0);
    this._financingsLoading.set(false);
    this._financingsError.set(null);
    // `_plateLookupUnavailable` NÃO entra: é saúde da integração de placa,
    // igual para todas as empresas, e zerá-la aqui só refaria uma chamada que
    // já se sabe indisponível.
  }

  /**
   * `apart`: para um seletor de outra tela. Não passa pelo estado da lista (`items`, `page`,
   * `total`, `error`), que uma resposta atrasada trocaria debaixo de quem está na lista.
   * `context`: quem pede e trata a falha sozinho marca `OWNED_HTTP_ERRORS`.
   */
  list(
    filters: VehicleFilters = {},
    options: { apart?: boolean; context?: HttpContext } = {},
  ): Observable<PagedResponse<VehicleListItem>> {
    const { context } = options;
    const params = listParams(filters);
    const answer = this.http.get<PagedResponse<VehicleListItem>>(BASE, context ? { params, context } : { params });
    if (options.apart) return answer;

    this._loading.set(true);
    this._error.set(null);
    return answer.pipe(
      tap((res) => {
        this._items.set(res.content ?? []);
        this._page.set(res.page ?? 0);
        this._size.set(res.size ?? 20);
        this._total.set(res.total ?? 0);
      }),
      catchError((err: HttpErrorResponse) => {
        this._error.set('Não foi possível carregar os veículos.');
        return throwError(() => err);
      }),
      finalize(() => this._loading.set(false)),
    );
  }

  /**
   * Detran passo 1 — quantos carros da frota atual estão sem dado para a consulta
   * (RENAVAM, UF ou o documento do dono). É o `total` de uma página de um item do
   * recorte `missingDetranData=true`; o back já deixa os vendidos de fora.
   *
   * Não passa pelo estado da lista (`items`/`total`): a contagem do aviso é uma
   * leitura à parte e não pode trocar a página que está na tela.
   *
   * `OWNED_HTTP_ERRORS`: é enriquecimento — se falhar, o aviso só não aparece. Sem a
   * marca, uma queda de rede daria dois toasts (o da lista e o desta contagem); a
   * sessão vencida (401) continua com o interceptor.
   */
  countMissingDetranData(): Observable<number> {
    return this.count({ missingDetranData: true });
  }

  /** Quantos veículos o recorte tem: a lista de um item só, lida à parte (ver acima). */
  count(filters: VehicleFilters = {}): Observable<number> {
    const params = listParams({ ...filters, page: 0, size: 1 });
    return this.http
      .get<PagedResponse<VehicleListItem>>(BASE, {
        params,
        context: new HttpContext().set(OWNED_HTTP_ERRORS, true),
      })
      .pipe(map((res) => res.total ?? 0));
  }

  /** `includePhoto` é opt-in, como na lista: quem omite não paga a ida ao storage. */
  getOne(
    id: string,
    // `silent`: leitura que ninguém pediu (a foto de enfeite); ver `SILENT_HTTP_ERRORS`.
    options: { includePhoto?: boolean; silent?: boolean } = {},
  ): Observable<Vehicle> {
    const params = options.includePhoto ? { includePhoto: 'true' } : undefined;
    const context = options.silent ? new HttpContext().set(SILENT_HTTP_ERRORS, true) : undefined;
    return this.http.get<Vehicle>(`${BASE}/${id}`, { params, context });
  }

  /**
   * Busca de dados pela placa (FEAT-0082, contrato congelado FEAT-0081).
   * 200 preenche; 204 emite `null` (placa não encontrada). Os demais status
   * (400/402/429/501/503) chegam como erro e quem chama traduz — em especial
   * o 501 (feature desligada), que alimenta `plateLookupUnavailable` para o
   * formulário parar de oferecer o botão nesta sessão.
   */
  plateLookup(plate: string): Observable<PlateLookupResult | null> {
    const params = new HttpParams().set('plate', plate);
    // OWNED_HTTP_ERRORS: sem a marca, o errorInterceptor toasta "Erro no
    // servidor" para TODO 5xx antes de o componente rodar — e 501 é o estado
    // ATUAL de produção (feature desligada), 503 tem nota discreta própria.
    // O formulário é o dono dos status de NEGÓCIO deste contrato; 401/sessão
    // vencida continua com o interceptor (por isso não é o SILENT).
    return this.http
      .get<PlateLookupResult>(`${BASE}/plate-lookup`, {
        params,
        observe: 'response',
        context: new HttpContext().set(OWNED_HTTP_ERRORS, true),
      })
      .pipe(
        map((res) => (res.status === 204 ? null : res.body)),
        tap(() => this._plateLookupUnavailable.set(false)),
        catchError((err: HttpErrorResponse) => {
          if (err.status === 501) this._plateLookupUnavailable.set(true);
          return throwError(() => err);
        }),
      );
  }

  /** 501 já visto nesta sessão — o formulário esconde o botão em silêncio. */
  private readonly _plateLookupUnavailable = signal(false);
  readonly plateLookupUnavailable = this._plateLookupUnavailable.asReadonly();

  create(payload: CreateVehicleRequest): Observable<Vehicle> {
    return this.http.post<Vehicle>(BASE, payload);
  }

  update(id: string, payload: UpdateVehicleRequest): Observable<Vehicle> {
    return this.http.put<Vehicle>(`${BASE}/${id}`, payload);
  }

  /**
   * FEAT-0085 — pede ao servidor que consulte a FIPE e grave o valor; devolve o veículo com o
   * `fipe` novo. Ação, não campo: o cliente nunca manda o preço. Corpo vazio = o servidor reusa
   * as coordenadas gravadas; sem nenhuma, 400 com a mensagem. `OWNED_HTTP_ERRORS`: quem chama
   * mostra o erro na própria linha da FIPE, não num toast.
   */
  refreshFipe(id: string, coordinates: RefreshFipeRequest | null = null): Observable<Vehicle> {
    return this.http.post<Vehicle>(`${BASE}/${id}/fipe`, coordinates ?? {}, {
      context: new HttpContext().set(OWNED_HTTP_ERRORS, true),
    });
  }

  /**
   * Manual status transition. Backend rejects RENTED (system-managed) and
   * returns 409 when there is an active rental. Cache is updated inline so
   * the list reflects the new status without a refetch.
   */
  updateStatus(id: string, status: 'AVAILABLE' | 'MAINTENANCE' | 'INACTIVE'): Observable<Vehicle> {
    return this.http.patch<Vehicle>(`${BASE}/${id}/status`, { status }).pipe(
      tap((v) =>
        this._items.update((list) => list.map((it) => (it.id === id ? { ...it, status: v.status } : it))),
      ),
    );
  }

  /**
   * Registra a venda do veículo (FEAT-0072). `amount` em CENTAVOS.
   *
   * O item sai do cache da listagem na hora: a lista operacional não mostra
   * vendido, e esperar um refetch deixaria na tela um carro que não é mais da
   * frota.
   */
  sell(id: string, payload: CreateVehicleSaleRequest): Observable<Vehicle> {
    return this.http.post<Vehicle>(`${BASE}/${id}/sale`, payload).pipe(
      tap(() => {
        // Sai da lista operacional E do total: sem decrementar, a paginação
        // anuncia "20 veículos" com 19 na tela. (O `remove()` carrega a mesma
        // dívida; corrigi-la lá é mudança de outro nó.)
        this._items.update((list) => {
          const next = list.filter((v) => v.id !== id);
          if (next.length !== list.length) this._total.update((t) => Math.max(0, t - 1));
          return next;
        });
      }),
    );
  }

  /**
   * Desfaz a venda (recompra). O backend responde **409** quando a frota já
   * reocupou a vaga do plano — quem chama traduz esse caso, porque a saída é
   * do usuário (liberar vaga ou subir de plano), não um erro técnico.
   */
  undoSale(id: string, reason: string): Observable<Vehicle> {
    const params = new HttpParams().set('reason', reason);
    return this.http.delete<Vehicle>(`${BASE}/${id}/sale`, { params });
  }

  remove(id: string): Observable<void> {
    return this.http.delete(`${BASE}/${id}`, { responseType: 'text' }).pipe(
      map(() => void 0),
      tap(() => this._items.update((list) => list.filter((v) => v.id !== id))),
    );
  }

  /**
   * Aggregated vehicle summary for the Gerência tab of the vehicle page.
   *
   * `OWNED_HTTP_ERRORS` nesta e nas duas leituras abaixo: a página mostra a falha no lugar
   * do dado, com "Tentar novamente". O toast seria a mesma notícia dada duas vezes.
   */
  getGerenciaSummary(vehicleId: string): Observable<GerenciaSummary> {
    return this.http.get<GerenciaSummary>(`${BASE}/${vehicleId}/gerencia/summary`, {
      context: new HttpContext().set(OWNED_HTTP_ERRORS, true),
    });
  }

  /**
   * Os aluguéis de um carro, só para leitura. Não passa por `RentalService.list()`:
   * aquele escreve na lista compartilhada que a tela de Aluguéis desenha, e esta
   * resposta chegando atrasada trocaria a tabela de lá pelas linhas de um carro só.
   */
  listRentals(
    vehicleId: string,
    status: RentalStatus,
    size: number,
  ): Observable<PagedResponse<RentalListItemDto>> {
    const params = new HttpParams()
      .set('vehicleId', vehicleId)
      .set('status', status)
      .set('size', String(size));
    return this.http.get<PagedResponse<RentalListItemDto>>(`${environment.apiUrl}/rentals`, {
      params,
      context: new HttpContext().set(OWNED_HTTP_ERRORS, true),
    });
  }

  /** O que falta resolver neste veículo, já na ordem de urgência. Lista vazia = nada. */
  getPendencias(vehicleId: string): Observable<VehiclePendencia[]> {
    return this.http.get<VehiclePendencia[]>(`${BASE}/${vehicleId}/gerencia/pendencias`, {
      context: new HttpContext().set(OWNED_HTTP_ERRORS, true),
    });
  }

  listFinancings(vehicleId: string): Observable<Financing[]> {
    return this.http.get<Financing[]>(`${BASE}/${vehicleId}/financings`);
  }

  createFinancing(
    vehicleId: string,
    payload: CreateFinancingRequest,
  ): Observable<Financing> {
    return this.http.post<Financing>(`${BASE}/${vehicleId}/financings`, payload);
  }

  markPaidOff(
    vehicleId: string,
    financingId: string,
    payload: MarkPaidOffRequest = {},
    context?: HttpContext,
  ): Observable<Financing> {
    return this.http.patch<Financing>(
      `${BASE}/${vehicleId}/financings/${financingId}/paid-off`,
      payload,
      { context },
    );
  }

  deleteFinancing(vehicleId: string, financingId: string, context?: HttpContext): Observable<void> {
    return this.http
      .delete(`${BASE}/${vehicleId}/financings/${financingId}`, { responseType: 'text', context })
      .pipe(map(() => void 0));
  }

  /** Fleet-wide financing detail (GET /v1/financings/{id}). */
  getFleetFinancing(id: string): Observable<FinancingDetail> {
    return this.http.get<FinancingDetail>(`${FLEET_FINANCINGS_BASE}/${id}`);
  }

  /**
   * Marca uma parcela como paga. Payload é opcional — backend usa hoje/valor
   * da parcela quando ausente. Retorna o detalhe completo com o cronograma
   * refrescado, incluindo os KPIs `paidCents/remainingCents` já derivados.
   */
  payFinancingInstallment(
    financingId: string,
    installmentId: string,
    payload: { paidAt?: string; paidAmountCents?: number } = {},
  ): Observable<FinancingDetail> {
    return this.http.post<FinancingDetail>(
      `${FLEET_FINANCINGS_BASE}/${financingId}/installments/${installmentId}/pay`,
      payload,
    );
  }

  /**
   * Undo a previous mark-as-paid on a financing installment. Backend clears
   * the paidDate/paidAmount + reverts status to PENDING/OVERDUE based on the
   * dueDate. Returns the refreshed detail.
   */
  unpayFinancingInstallment(
    financingId: string,
    installmentId: string,
  ): Observable<FinancingDetail> {
    return this.http.post<FinancingDetail>(
      `${FLEET_FINANCINGS_BASE}/${financingId}/installments/${installmentId}/unpay`,
      {},
    );
  }

  /** Fleet-wide financings listing (GET /v1/financings). */
  listFleetFinancings(
    filters: FinancingFilters = {},
  ): Observable<PagedResponse<FinancingListItem>> {
    this._financingsLoading.set(true);
    this._financingsError.set(null);

    return this.queryFleetFinancings(filters)
      .pipe(
        tap((res) => {
          this._financings.set(res.content ?? []);
          this._financingsPage.set(res.page ?? 0);
          this._financingsSize.set(res.size ?? 20);
          this._financingsTotal.set(res.total ?? 0);
        }),
        catchError((err: HttpErrorResponse) => {
          this._financingsError.set('Não foi possível carregar os financiamentos.');
          return throwError(() => err);
        }),
        finalize(() => this._financingsLoading.set(false)),
      );
  }

  /** The same listing without touching the list on screen (a count, the contract of one car). */
  queryFleetFinancings(
    filters: FinancingFilters,
    context?: HttpContext,
  ): Observable<PagedResponse<FinancingListItem>> {
    let params = new HttpParams();
    if (filters.vehicleId) params = params.set('vehicleId', filters.vehicleId);
    if (filters.status) params = params.set('status', filters.status);
    if (filters.sort) params = params.set('sort', filters.sort);
    if (filters.page !== undefined) params = params.set('page', String(filters.page));
    if (filters.size !== undefined) params = params.set('size', String(filters.size));
    return this.http.get<PagedResponse<FinancingListItem>>(FLEET_FINANCINGS_BASE, { params, context });
  }

  // ------------------------------------------------------------------ anexos

  listDocuments(vehicleId: string): Observable<VehicleDocument[]> {
    return this.http.get<VehicleDocument[]>(`${BASE}/${vehicleId}/documents`);
  }

  /**
   * Anexa um arquivo (multipart: `file` + `kind`). Sem `reportProgress` DE
   * PROPÓSITO: o app usa `withFetch()` e o `FetchBackend` nunca emite
   * `UploadProgress` — pedir progresso só produziria uma barra falsa. A UI
   * mostra estado indeterminado com cancelamento real.
   */
  uploadDocument(
    vehicleId: string,
    kind: VehicleDocumentKind,
    file: File,
  ): Observable<VehicleDocument> {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    return this.http.post<VehicleDocument>(`${BASE}/${vehicleId}/documents`, form);
  }

  /**
   * URL assinada de TTL curto — o bucket é privado, o path nunca sai do
   * backend. A rota é `/signed-url`, NÃO `/url`: todo endpoint de documento
   * deste projeto usa `/signed-url`, e errar isso é um 404 silencioso.
   */
  documentSignedUrl(vehicleId: string, documentId: string): Observable<VehicleDocumentUrl> {
    return this.http.get<VehicleDocumentUrl>(
      `${BASE}/${vehicleId}/documents/${documentId}/signed-url`,
    );
  }

  deleteDocument(vehicleId: string, documentId: string): Observable<void> {
    return this.http
      .delete(`${BASE}/${vehicleId}/documents/${documentId}`, { responseType: 'text' })
      .pipe(map(() => void 0));
  }
}
