import {
  HttpClient,
  HttpContext,
  HttpErrorResponse,
  HttpEvent,
  HttpParams,
} from '@angular/common/http';
import { Injectable, Signal, WritableSignal, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, forkJoin, map, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import { TenantResetRegistry } from '../../services/tenant-reset.registry';
import { OverdueFeeSummary } from '../../types/overdue.types';
import { normalizeChargePreview } from '../../utils/rental-charge-preview';
import { PagedResponse } from '../../types/paged.types';
import {
  CancelRentalPayload,
  CompleteRentalPayload,
  CreateRentalRequest,
  RentalChargeDto,
  RentalChargePreviewDto,
  RentalChargeReconcileDto,
  ChargeCancelResponse,
  RentalChargeRetryDto,
  RentalDocumentDto,
  RentalFilters,
  RentalListItemDto,
  RentalPreflightRequest,
  RentalPreflightResponse,
  RentalReadinessQuery,
  RentalReadinessResponse,
  RentalPhotoAngle,
  RentalPhotoDto,
  RentalPhotoKind,
  RentalResponseDto,
  RentalStatusHistoryDto,
  RentalSupportCancelResponse,
  RentalSupportDeleteResponse,
  RentalUpdateRequest,
  SignatureStatusDto,
  SignedUrlDto,
  SignerRequest,
} from '../../types/rental.types';

const BASE = `${environment.apiUrl}/rentals`;

/**
 * Consolidated per-rental snapshot cached by {@link RentalService}. Compiled
 * from the documents + photos + signature endpoints so consumers
 * (checklist / contract card / inspection card) share a single fetch.
 */
export interface RentalStateSnapshot {
  documents: RentalDocumentDto[];
  checkinPhotos: RentalPhotoDto[];
  checkoutPhotos: RentalPhotoDto[];
  contractSignature: SignatureStatusDto | null;
}

@Injectable({ providedIn: 'root' })
export class RentalService {
  private readonly http = inject(HttpClient);

  private readonly _items = signal<RentalListItemDto[]>([]);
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

  // ------- Per-rental shared state (source of truth for docs/photos/signature) -------
  private readonly stateStore = new Map<string, WritableSignal<RentalStateSnapshot | null>>();
  private readonly failedStore = new Map<string, WritableSignal<boolean>>();
  private readonly inFlight = new Map<string, boolean>();

  /** Sobe a cada troca de contexto: a resposta pedida antes dela não escreve na sessão nova. */
  private epoch = 0;

  constructor() {
    // Troca de empresa e fim de sessão zeram este cache (FIX-0272).
    inject(TenantResetRegistry).register(() => this.reset());
  }

  /** Zera a lista e os documentos lidos: placas e contratos de quem saiu não são de quem entra. */
  reset(): void {
    this.epoch++;
    this._items.set([]);
    this._page.set(0);
    this._size.set(20);
    this._total.set(0);
    this._loading.set(false);
    this._error.set(null);
    for (const slot of this.stateStore.values()) slot.set(null);
    this.stateStore.clear();
    this.failedStore.clear();
    this.inFlight.clear();
  }

  private stateSlot(rentalId: string): WritableSignal<RentalStateSnapshot | null> {
    let slot = this.stateStore.get(rentalId);
    if (!slot) {
      slot = signal<RentalStateSnapshot | null>(null);
      this.stateStore.set(rentalId, slot);
    }
    return slot;
  }

  /**
   * Read-only view of the shared snapshot. Returns `null` until the first
   * {@link loadRentalState} completes for this id.
   */
  rentalState(rentalId: string): Signal<RentalStateSnapshot | null> {
    return this.stateSlot(rentalId).asReadonly();
  }

  /** The last read of the shared snapshot failed: what is on screen may be old, or nothing. */
  rentalStateFailed(rentalId: string): Signal<boolean> {
    return this.failedSlot(rentalId).asReadonly();
  }

  private failedSlot(rentalId: string): WritableSignal<boolean> {
    let slot = this.failedStore.get(rentalId);
    if (!slot) this.failedStore.set(rentalId, (slot = signal(false)));
    return slot;
  }

  /**
   * Fetch (or refetch) documents + photos + signature in parallel and populate
   * the shared signal. Safe to call from every consumer's ngOnInit — repeated
   * concurrent calls for the same id are coalesced.
   */
  loadRentalState(rentalId: string): void {
    if (this.inFlight.get(rentalId)) return;
    this.inFlight.set(rentalId, true);
    const slot = this.stateSlot(rentalId);
    const failed = this.failedSlot(rentalId);
    failed.set(false);
    // A failed read is never an empty list: a signed contract would look missing.
    const fail = () => {
      failed.set(true);
      this.inFlight.set(rentalId, false);
    };
    const done = (snapshot: RentalStateSnapshot) => {
      slot.set(snapshot);
      this.inFlight.set(rentalId, false);
    };
    forkJoin({
      documents: this.listDocuments(rentalId),
      checkinPhotos: this.listPhotos(rentalId, 'CHECKIN'),
      checkoutPhotos: this.listPhotos(rentalId, 'CHECKOUT'),
    }).subscribe({
      next: (read) => {
        const hasContract = read.documents.some((d) => d.kind === 'CONTRACT');
        if (!hasContract) return done({ ...read, contractSignature: null });
        this.getContractSignatureStatus(rentalId).subscribe({
          next: (contractSignature) => done({ ...read, contractSignature }),
          error: () => {
            // A assinatura já lida continua valendo: um erro de rede não rebaixa um PENDING.
            const contractSignature = slot()?.contractSignature;
            if (contractSignature) done({ ...read, contractSignature });
            else fail();
          },
        });
      },
      error: fail,
    });
  }

  /** Alias for {@link loadRentalState} — bypasses the in-flight guard by resetting it. */
  refreshRentalState(rentalId: string): void {
    this.inFlight.set(rentalId, false);
    this.loadRentalState(rentalId);
  }

  /**
   * Writes a signature DTO the caller ALREADY has (e.g. the body returned by
   * mark-signed / request-signature) straight into the shared snapshot, with no
   * extra round-trip. Prevents the flaky-network hole: the write commits, the
   * follow-up GET dies, and the UI would otherwise stay on the stale status.
   *
   * Returns `false` when the snapshot hasn't hydrated yet — the caller should
   * then fall back to {@link refreshContractSignature}.
   */
  applyContractSignature(rentalId: string, signature: SignatureStatusDto): boolean {
    const slot = this.stateSlot(rentalId);
    const current = slot();
    if (!current) return false;
    slot.set({ ...current, contractSignature: signature });
    return true;
  }

  /**
   * Lighter refresh triggered by the contract card's 30s Autentique poll — only
   * updates `contractSignature` on the shared snapshot, avoids re-fetching docs
   * and photos.
   */
  refreshContractSignature(rentalId: string): void {
    const slot = this.stateSlot(rentalId);
    if (!slot()) {
      this.loadRentalState(rentalId);
      return;
    }
    this.getContractSignatureStatus(rentalId).subscribe({
      // Sobre o que está na tela AGORA: um PDF trocado durante a leitura não volta atrás.
      next: (contractSignature) => slot.update((now) => now && { ...now, contractSignature }),
      error: () => {
        /* keep previous status — transient network failures shouldn't flip UI. */
      },
    });
  }

  /**
   * `apart`: para quem só lê (a lista de Veículos dizendo com quem está cada carro). Não passa pelo
   * estado da lista daqui, e a falha é de quem pediu.
   */
  list(
    filters: RentalFilters = {},
    options: { apart?: boolean } = {},
  ): Observable<PagedResponse<RentalListItemDto>> {
    let params = new HttpParams();
    if (filters.status) params = params.set('status', filters.status);
    if (filters.vehicleId) params = params.set('vehicleId', filters.vehicleId);
    if (filters.driverId) params = params.set('driverId', filters.driverId);
    if (filters.from) params = params.set('from', filters.from);
    if (filters.to) params = params.set('to', filters.to);
    if (filters.overdueCharges) params = params.set('overdueCharges', 'true');
    if (filters.page !== undefined) params = params.set('page', String(filters.page));
    if (filters.size !== undefined) params = params.set('size', String(filters.size));

    if (options.apart) {
      const context = new HttpContext().set(OWNED_HTTP_ERRORS, true);
      return this.http.get<PagedResponse<RentalListItemDto>>(BASE, { params, context });
    }

    this._loading.set(true);
    this._error.set(null);
    const epoch = this.epoch;
    return this.http
      .get<PagedResponse<RentalListItemDto>>(BASE, { params })
      .pipe(
        tap((res) => {
          if (epoch !== this.epoch) return;
          this._items.set(res.content ?? []);
          this._page.set(res.page ?? 0);
          this._size.set(res.size ?? 20);
          this._total.set(res.total ?? 0);
        }),
        catchError((err: HttpErrorResponse) => {
          if (epoch === this.epoch) this._error.set('Não foi possível carregar os aluguéis.');
          return throwError(() => err);
        }),
        finalize(() => {
          if (epoch === this.epoch) this._loading.set(false);
        }),
      );
  }

  /** Without access to charges they do not come at all: the pages read an empty list. */
  getById(id: string, context?: HttpContext): Observable<RentalResponseDto> {
    const read = this.http.get<RentalResponseDto>(`${BASE}/${id}`, { context });
    return read.pipe(map((r) => (r.charges ? r : { ...r, charges: [] })));
  }

  create(payload: CreateRentalRequest, context?: HttpContext): Observable<RentalResponseDto> {
    return this.http.post<RentalResponseDto>(BASE, payload, { context });
  }

  /**
   * Prévia das cobranças que o create geraria, com o corpo dele. **Leitura pura**: nada é gravado.
   *
   * A resposta passa por {@link normalizeChargePreview} — ÚNICO ponto que conhece
   * o formato cru, de modo que uma mudança de contrato se corrige num lugar só.
   */
  chargePreview(payload: CreateRentalRequest, context?: HttpContext): Observable<RentalChargePreviewDto> {
    return this.http
      .post<Partial<RentalChargePreviewDto>>(`${BASE}/charge-preview`, payload, { context })
      .pipe(map((raw) => normalizeChargePreview(raw)));
  }

  /**
   * FIX-0752 — confere o que o create/edit recusaria, SEM gravar nada. Mesmo corpo
   * do {@link create} (+ `rentalId` na edição). Responde 200 mesmo com problemas:
   * eles vêm em `issues`; os avisos que não bloqueiam, em `warnings`.
   */
  preflight(payload: RentalPreflightRequest, context?: HttpContext): Observable<RentalPreflightResponse> {
    return this.http.post<RentalPreflightResponse>(`${BASE}/preflight`, payload, { context });
  }

  /**
   * Rental readiness: what the chosen driver and/or vehicle lack for a rental starting on
   * `start`. Read-only; the same `missing` list the preflight and the create 409 carry.
   */
  readiness(query: RentalReadinessQuery): Observable<RentalReadinessResponse> {
    let params = new HttpParams().set('start', query.start);
    if (query.driverId) params = params.set('driverId', query.driverId);
    if (query.vehicleId) params = params.set('vehicleId', query.vehicleId);
    if (query.contractMode) params = params.set('contractMode', query.contractMode);
    return this.http.get<RentalReadinessResponse>(`${BASE}/readiness`, { params });
  }

  update(id: string, payload: RentalUpdateRequest, context?: HttpContext): Observable<RentalResponseDto> {
    return this.http.put<RentalResponseDto>(`${BASE}/${id}`, payload, { context });
  }

  cancel(id: string, payload?: CancelRentalPayload): Observable<RentalResponseDto> {
    return this.http.post<RentalResponseDto>(`${BASE}/${id}/cancel`, payload ?? {});
  }

  /**
   * Manually activate a RESERVED rental created with automaticCharge=false.
   * Skips the Asaas webhook path entirely.
   */
  activate(id: string): Observable<RentalResponseDto> {
    return this.http.post<RentalResponseDto>(`${BASE}/${id}/activate`, {});
  }

  complete(id: string, payload?: CompleteRentalPayload): Observable<RentalResponseDto> {
    return this.http.post<RentalResponseDto>(`${BASE}/${id}/complete`, payload ?? {});
  }

  /**
   * V53 — prévia da multa por devolução em atraso. **Leitura pura**: não grava
   * nada e não chama gateway de pagamento, então é seguro chamar a cada
   * mudança de data/hora no popup de conclusão.
   *
   * `returnedAt` viaja como data-e-hora LOCAL, sem offset
   * (`2026-07-22T23:00:00`) — o backend compara relógio de parede com relógio
   * de parede. Nada é convertido aqui de propósito. Omitido = agora, no fuso
   * do servidor.
   *
   * Quando a multa JÁ foi lançada, a resposta vem com `chargeId` preenchido e
   * descreve o que foi cobrado — a tela não deve sugerir um segundo lançamento.
   */
  overduePreview(id: string, returnedAt?: string): Observable<OverdueFeeSummary> {
    let params = new HttpParams();
    if (returnedAt) params = params.set('returnedAt', returnedAt);
    return this.http.get<OverdueFeeSummary>(`${BASE}/${id}/overdue-preview`, { params });
  }

  /**
   * DELETE /rentals/{id}. `removeOverdueCharges` viaja como query param (não body):
   * `true` apaga também no Asaas as cobranças vencidas e não pagas.
   */
  remove(id: string, removeOverdueCharges = false, context?: HttpContext): Observable<void> {
    const params = new HttpParams().set('removeOverdueCharges', removeOverdueCharges);
    return this.http.delete<void>(`${BASE}/${id}`, { params, context });
  }

  /**
   * FEAT-0347 — cancelar na sessão de EDIÇÃO do admin. Mesma rota do dono; a resposta
   * traz, além do aluguel, o desfecho de cada cobrança no Asaas (`chargeRemovals`).
   */
  supportCancel(
    id: string,
    removeOverdueCharges: boolean,
  ): Observable<RentalSupportCancelResponse> {
    return this.http.post<RentalSupportCancelResponse>(`${BASE}/${id}/cancel`, {
      removeOverdueCharges,
    });
  }

  /**
   * FEAT-0347 — excluir na sessão de EDIÇÃO: 200 com o desfecho por cobrança. Com cobrança
   * paga o servidor responde 400 `PAID_CHARGES_WOULD_BE_LOST` até vir `acknowledgePaidChargesLoss`.
   */
  supportRemove(
    id: string,
    options: { removeOverdueCharges: boolean; acknowledgePaidChargesLoss: boolean },
  ): Observable<RentalSupportDeleteResponse> {
    let params = new HttpParams().set('removeOverdueCharges', options.removeOverdueCharges);
    if (options.acknowledgePaidChargesLoss) {
      params = params.set('acknowledgePaidChargesLoss', true);
    }
    return this.http.delete<RentalSupportDeleteResponse>(`${BASE}/${id}`, { params });
  }

  /**
   * Histórico de transições de status. Ordenado do mais recente pro mais antigo.
   * Cross-tenant retorna 404 no backend.
   */
  history(id: string): Observable<RentalStatusHistoryDto[]> {
    return this.http.get<RentalStatusHistoryDto[]>(`${BASE}/${id}/history`);
  }

  /**
   * Regerar cobrança FAILED. Backend: POST /v1/rentals/{rentalId}/charges/{chargeId}/retry.
   * Retorna outcome ('RETRIED' | 'ALREADY_PAID' | 'ALREADY_REFUNDED') e novo external id.
   */
  // -------- Documentos (contrato + laudos gerados) --------

  /**
   * Upload do PDF de contrato via multipart. Substitui contrato anterior
   * quando já existe (backend faz replace atômico).
   */
  uploadContract(rentalId: string, file: File): Observable<RentalDocumentDto> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<RentalDocumentDto>(`${BASE}/${rentalId}/contract`, form);
  }

  /**
   * Versão do upload que emite HttpEvents. Existe por causa do CANCEL:
   * `unsubscribe()` na Subscription aborta o request no browser. O caller lê
   * apenas `HttpEventType.Response` pra recuperar o DTO — o app usa
   * `withFetch()` e o FetchBackend NUNCA emite `UploadProgress`, por isso a
   * barra do card é indeterminada e não há `reportProgress` aqui.
   */
  uploadContractWithProgress(
    rentalId: string,
    file: File,
  ): Observable<HttpEvent<RentalDocumentDto>> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<RentalDocumentDto>(`${BASE}/${rentalId}/contract`, form, {
      observe: 'events',
    });
  }

  listDocuments(rentalId: string): Observable<RentalDocumentDto[]> {
    return this.http.get<RentalDocumentDto[]>(`${BASE}/${rentalId}/documents`);
  }

  /** URL assinada de curta duração (TTL definido pelo backend). */
  documentSignedUrl(rentalId: string, documentId: string): Observable<SignedUrlDto> {
    return this.http.get<SignedUrlDto>(
      `${BASE}/${rentalId}/documents/${documentId}/signed-url`,
    );
  }

  deleteDocument(rentalId: string, documentId: string): Observable<void> {
    return this.http.delete<void>(`${BASE}/${rentalId}/documents/${documentId}`);
  }

  // -------- Assinatura eletrônica (Autentique) --------

  requestContractSignature(
    rentalId: string,
    signers: SignerRequest[],
  ): Observable<SignatureStatusDto> {
    return this.http.post<SignatureStatusDto>(
      `${BASE}/${rentalId}/contract/signature`,
      { signers },
    );
  }

  getContractSignatureStatus(rentalId: string): Observable<SignatureStatusDto> {
    return this.http.get<SignatureStatusDto>(`${BASE}/${rentalId}/contract/signature`);
  }

  /**
   * Marca um contrato MANUAL (papel já assinado fisicamente) como assinado, sem
   * passar por provider de assinatura eletrônica. O backend reusa de propósito o
   * mesmo `SignatureStatusDto` do polling — o front só precisa refazer o refresh
   * de status pra UI reagir. Body vazio: o backend deriva tudo do path + do token.
   */
  markContractSigned(rentalId: string): Observable<SignatureStatusDto> {
    return this.http.post<SignatureStatusDto>(`${BASE}/${rentalId}/contract/mark-signed`, {});
  }

  // -------- Vistoria (fotos + PDF de laudo) --------

  uploadPhoto(
    rentalId: string,
    kind: RentalPhotoKind,
    angle: RentalPhotoAngle,
    file: File,
  ): Observable<RentalPhotoDto> {
    const form = new FormData();
    form.append('file', file);
    const params = new HttpParams().set('kind', kind).set('angle', angle);
    return this.http.post<RentalPhotoDto>(`${BASE}/${rentalId}/photos`, form, { params });
  }

  /** Variante com progresso + cancel. Ver {@link uploadContractWithProgress}. */
  uploadPhotoWithProgress(
    rentalId: string,
    kind: RentalPhotoKind,
    angle: RentalPhotoAngle,
    file: File,
  ): Observable<HttpEvent<RentalPhotoDto>> {
    const form = new FormData();
    form.append('file', file);
    const params = new HttpParams().set('kind', kind).set('angle', angle);
    return this.http.post<RentalPhotoDto>(`${BASE}/${rentalId}/photos`, form, {
      params,
      reportProgress: true,
      observe: 'events',
    });
  }

  listPhotos(rentalId: string, kind: RentalPhotoKind): Observable<RentalPhotoDto[]> {
    const params = new HttpParams().set('kind', kind);
    return this.http.get<RentalPhotoDto[]>(`${BASE}/${rentalId}/photos`, { params });
  }

  deletePhoto(rentalId: string, photoId: string): Observable<void> {
    return this.http.delete<void>(`${BASE}/${rentalId}/photos/${photoId}`);
  }

  /**
   * Gera uma cobrança one-off do valor da caução (Asaas). Backend valida:
   * `caucaoAmount > 0`, `caucaoPaid === false`, sem CAUCAO aberta.
   */
  createCaucaoCharge(rentalId: string): Observable<RentalChargeDto> {
    return this.http.post<RentalChargeDto>(`${BASE}/${rentalId}/caucao-charge`, {});
  }

  /**
   * Marca a caução como paga (fluxo manual, `automaticCharge=false`).
   * Backend cria uma CAUCAO charge inline com status PAID caso ainda não
   * exista OU marca a PENDING existente como PAID. Side effect: seta
   * `rental.caucaoPaid=true`. Quando `paidAt` é omitido o BE cai em
   * `rental.startDate`.
   */
  markCaucaoAsPaid(rentalId: string, paidAt?: string): Observable<RentalResponseDto> {
    const body = paidAt ? { paidAt } : {};
    return this.http.post<RentalResponseDto>(
      `${BASE}/${rentalId}/caucao-charge/mark-paid`,
      body,
    );
  }

  /**
   * F5 (23/11) — estorno automático da caução que o Asaas não confirmou ao encerrar.
   * `AUTOMATIC` tenta de novo no Asaas (409 se falhar de novo); `MANUAL` registra a
   * devolução por fora. 409 quando não há estorno pendente.
   */
  settlePendingCaucaoRefund(
    rentalId: string,
    method: 'AUTOMATIC' | 'MANUAL',
  ): Observable<RentalResponseDto> {
    return this.http.post<RentalResponseDto>(`${BASE}/${rentalId}/caucao-refund`, { method });
  }

  /**
   * Desmarca a caução como paga — reverte a CAUCAO charge para PENDING e
   * `rental.caucaoPaid=false`. Apenas para `automaticCharge=false`.
   */
  unmarkCaucaoAsPaid(rentalId: string): Observable<RentalResponseDto> {
    return this.http.post<RentalResponseDto>(
      `${BASE}/${rentalId}/caucao-charge/unmark-paid`,
      {},
    );
  }

  /**
   * Manual mark-as-paid for a rental charge — only allowed when the rental
   * was created with `automaticCharge=false` (i.e. Asaas is not managing it).
   * Backend rejects with 400 for automatic rentals or non-eligible statuses.
   * `paidAt` is the yyyy-MM-dd date the operator confirms as the payment date.
   */
  markChargeAsPaid(
    rentalId: string,
    chargeId: string,
    paidAt: string,
  ): Observable<RentalChargeDto> {
    return this.http.post<RentalChargeDto>(
      `${BASE}/${rentalId}/charges/${chargeId}/mark-paid`,
      { paidAt },
    );
  }

  /**
   * Undo a manual mark-as-paid. Only meaningful when the rental was created
   * with `automaticCharge=false` — automatic (Asaas-managed) rentals reject.
   */
  unmarkChargeAsPaid(rentalId: string, chargeId: string): Observable<RentalChargeDto> {
    return this.http.post<RentalChargeDto>(
      `${BASE}/${rentalId}/charges/${chargeId}/unmark-paid`,
      {},
    );
  }

  /**
   * Cancela UMA cobrança de caução aberta (`POST .../charges/{chargeId}/cancel`).
   * O corpo só existe quando há observação — `note` vazia não viaja. O
   * desfecho vem em `outcome`; ver `ChargeCancelOutcome`.
   */
  cancelCharge(
    rentalId: string,
    chargeId: string,
    note?: string,
    markCaucaoReceived = false,
  ): Observable<ChargeCancelResponse> {
    const trimmed = note?.trim();
    // `markCaucaoReceived`: "cancelar no Asaas e marcar como recebida por fora" numa
    // ação só. O servidor só marca depois que o Asaas confirmar o cancelamento.
    const body: { note?: string; markCaucaoReceived?: true } = {};
    if (trimmed) body.note = trimmed;
    if (markCaucaoReceived) body.markCaucaoReceived = true;
    return this.http.post<ChargeCancelResponse>(
      `${BASE}/${rentalId}/charges/${chargeId}/cancel`,
      body,
    );
  }

  /**
   * Pergunta ao gateway o status REAL da cobrança e grava o que ele responder
   * (OWNER/MANAGER, só cobrança que existe no gateway). Não é baixa manual: se o
   * Asaas disser que não foi paga, nada muda.
   *
   * Há uma janela mínima por cobrança entre duas consultas — o backend responde
   * 409 com a mensagem pronta dentro dela; a tela a exibe como veio.
   */
  reconcileCharge(rentalId: string, chargeId: string): Observable<RentalChargeReconcileDto> {
    return this.http.post<RentalChargeReconcileDto>(
      `${BASE}/${rentalId}/charges/${chargeId}/reconcile`,
      {},
    );
  }

  retryCharge(rentalId: string, chargeId: string): Observable<RentalChargeRetryDto> {
    return this.http.post<RentalChargeRetryDto>(
      `${BASE}/${rentalId}/charges/${chargeId}/retry`,
      {},
    );
  }
}
