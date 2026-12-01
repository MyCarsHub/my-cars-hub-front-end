import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PagedResponse } from '../../types/paged.types';
import {
  AdminCompanyDetail,
  AdminCompanyListItem,
  AdminCompanyStatus,
  AdminVehicleBonus,
} from '../../types/admin-company.types';
import type { CompanyEngagement, CompanySegment, SegmentCounts } from '../../types/admin-segments.types';

const API_BASE = `${environment.apiUrl}/admin/companies`;

export interface LoadCompaniesOptions {
  search?: string | null;
  status?: AdminCompanyStatus | 'ALL' | null;
  planCode?: string | null;
  page?: number;
  size?: number;
  /** Segmentos (18/11/2026): um código de segmento; nulo/ausente = todas. */
  segment?: CompanySegment | null;
  /** `true` só internas, `false` só clientes; ausente = todas (como antes). */
  internal?: boolean | null;
  /** Só testes em andamento que vencem em até N dias (a regra do chip do Painel); sem internas. */
  trialEndsWithinDays?: number | null;
  /** Ordenação do servidor (`createdAt` quando ausente); `trialEndsAt` = fim do teste. */
  sort?: 'createdAt' | 'mrr' | 'mrrReal' | 'managed' | 'lastAccess' | 'name' | 'trialEndsAt' | null;
  dir?: 'asc' | 'desc' | null;
}

/** Envelope da lista: o paginado de sempre mais as contagens por segmento. */
export interface AdminCompanyPage extends PagedResponse<AdminCompanyListItem> {
  segmentCounts?: SegmentCounts | null;
}

@Injectable({ providedIn: 'root' })
export class AdminCompaniesService {
  private readonly http = inject(HttpClient);

  private readonly _companies = signal<AdminCompanyListItem[]>([]);
  private readonly _page = signal(0);
  private readonly _size = signal(20);
  private readonly _total = signal(0);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _segmentCounts = signal<SegmentCounts>({});

  private readonly _detail = signal<AdminCompanyDetail | null>(null);
  private readonly _detailLoading = signal(false);
  private readonly _detailError = signal<string | null>(null);
  private readonly _statusUpdating = signal(false);
  private readonly _internalUpdating = signal(false);

  readonly companies = this._companies.asReadonly();
  readonly page = this._page.asReadonly();
  readonly size = this._size.asReadonly();
  readonly total = this._total.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  /** Contagens das pílulas de segmento (respeitam busca e "vence em N dias", não o segmento escolhido). */
  readonly segmentCounts = this._segmentCounts.asReadonly();

  readonly detail = this._detail.asReadonly();
  readonly detailLoading = this._detailLoading.asReadonly();
  readonly detailError = this._detailError.asReadonly();
  readonly statusUpdating = this._statusUpdating.asReadonly();
  readonly internalUpdating = this._internalUpdating.asReadonly();

  load(options: LoadCompaniesOptions = {}): Observable<AdminCompanyPage> {
    this._loading.set(true);
    this._error.set(null);

    let params = new HttpParams();
    if (options.search && options.search.trim().length > 0) {
      params = params.set('search', options.search.trim());
    }
    if (options.status && options.status !== 'ALL') {
      params = params.set('status', options.status);
    }
    if (options.planCode && options.planCode.trim().length > 0) {
      params = params.set('planCode', options.planCode.trim());
    }
    if (options.page !== undefined) {
      params = params.set('page', String(options.page));
    }
    if (options.size !== undefined) {
      params = params.set('size', String(options.size));
    }
    if (options.segment) {
      params = params.set('segment', options.segment);
    }
    if (options.internal === true || options.internal === false) {
      params = params.set('internal', String(options.internal));
    }
    if (options.trialEndsWithinDays) {
      params = params.set('trialEndsWithinDays', String(options.trialEndsWithinDays));
    }
    if (options.sort) {
      params = params.set('sort', options.sort);
    }
    if (options.dir) {
      params = params.set('dir', options.dir);
    }

    return this.http.get<AdminCompanyPage>(API_BASE, { params }).pipe(
      tap((res) => {
        this._companies.set(res.content ?? []);
        this._segmentCounts.set(res.segmentCounts ?? {});
        this._page.set(res.page ?? 0);
        this._size.set(res.size ?? 20);
        this._total.set(res.total ?? 0);
      }),
      catchError((err: HttpErrorResponse) => {
        this._error.set('Não foi possível carregar as empresas. Tente novamente.');
        return throwError(() => err);
      }),
      finalize(() => this._loading.set(false)),
    );
  }

  /**
   * FIX-0457 — descarta o detalhe de OUTRA empresa antes de buscar esta.
   *
   * `_detail` e um signal COMPARTILHADO, e `updateStatus`/`updateInternal`
   * gravam nele mesmo quando a acao partiu da LISTA, com a pagina de detalhe
   * fechada. Sem este descarte, abrir a empresa B logo depois de agir sobre a A
   * renderiza os dados de A sob o cabecalho de B ate o GET responder, porque
   * `admin-company-detail.html` so mostra o esqueleto enquanto `!detail()`.
   * Num painel onde o admin decide sobre empresas, o dado errado por um
   * instante e pior que vazio: o piscar e curto e ninguem desconfia do que leu.
   *
   * O descarte e CONDICIONAL de proposito. Quando o id e o mesmo — `reload()`,
   * ou uma acao disparada de dentro da propria pagina — manter o que ja esta na
   * tela e o comportamento desejado: a pagina atualiza sem piscar para o
   * esqueleto. So a troca de empresa limpa.
   */
  loadDetail(id: string): Observable<AdminCompanyDetail> {
    if (this._detail()?.id !== id) {
      this._detail.set(null);
    }
    this._detailLoading.set(true);
    this._detailError.set(null);
    return this.http.get<AdminCompanyDetail>(`${API_BASE}/${id}`).pipe(
      tap((res) => this._detail.set(res)),
      catchError((err: HttpErrorResponse) => {
        this._detailError.set('Não foi possível carregar a empresa.');
        return throwError(() => err);
      }),
      finalize(() => this._detailLoading.set(false)),
    );
  }

  updateStatus(id: string, active: boolean): Observable<AdminCompanyDetail> {
    this._statusUpdating.set(true);
    return this.http
      .patch<AdminCompanyDetail>(`${API_BASE}/${id}/status`, { active })
      .pipe(
        tap((res) => {
          this._detail.set(res);
          this._companies.update((list) =>
            list.map((c) =>
              c.id === res.id
                ? { ...c, status: res.status, active: res.active }
                : c,
            ),
          );
        }),
        finalize(() => this._statusUpdating.set(false)),
      );
  }

  /**
   * FEAT-0141 — marca/desmarca a empresa como INTERNA (backend: FEAT-0138).
   *
   * O corpo SEMPRE leva `internal`: o backend exige o campo (`@NotNull`) porque
   * um booleano ausente viraria `false` no unboxing e DESMARCARIA a empresa em
   * silencio. A resposta e o detalhe completo, entao a linha da listagem e
   * sincronizada a partir dele — quem recarregar ve o que marcou.
   */
  updateInternal(id: string, internal: boolean): Observable<AdminCompanyDetail> {
    this._internalUpdating.set(true);
    return this.http
      .patch<AdminCompanyDetail>(`${API_BASE}/${id}/internal`, { internal })
      .pipe(
        tap((res) => {
          this._detail.set(res);
          this._companies.update((list) =>
            list.map((c) => (c.id === res.id ? { ...c, internal: res.internal } : c)),
          );
        }),
        finalize(() => this._internalUpdating.set(false)),
      );
  }

  /**
   * Depois de registrar um contato: a resposta já traz o `engagement` novo, então a linha e o
   * detalhe abertos trocam o bloco sem recarregar a lista inteira.
   */
  patchEngagement(id: string, engagement: CompanyEngagement): void {
    this._companies.update((list) => list.map((c) => (c.id === id ? { ...c, engagement } : c)));
    const detail = this._detail();
    if (detail?.id === id) this._detail.set({ ...detail, engagement });
  }

  /** Depois de dar, trocar ou tirar o bônus de veículos: o detalhe aberto troca sem recarregar. */
  patchVehicleBonus(id: string, vehicleBonus: AdminVehicleBonus | null): void {
    const detail = this._detail();
    if (detail?.id === id) this._detail.set({ ...detail, vehicleBonus });
  }

  clearDetail(): void {
    this._detail.set(null);
    this._detailError.set(null);
  }
}
