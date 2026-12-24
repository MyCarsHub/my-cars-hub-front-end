import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { PagedResponse } from '../types/paged.types';
import {
  CreateFineRequest,
  DecideFineResponsibilityRequest,
  Fine,
  FINE_QUERY_MAX,
  FineFilters,
  FineListItem,
  FineRentalSuggestion,
  FineSummary,
  PayFineRequest,
  UpdateFineRequest,
} from '../types/fine.types';
import { ownedErrors } from './http-errors.context';
import { TenantResetRegistry } from './tenant-reset.registry';

const BASE = `${environment.apiUrl}/fines`;

@Injectable({ providedIn: 'root' })
export class FinesService {
  private readonly http = inject(HttpClient);

  private readonly _items = signal<FineListItem[]>([]);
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
   * Zera o cache para o estado inicial. Registrado no `TenantCachesService`:
   * o serviço é `providedIn: 'root'` e sobrevive tanto ao fim da sessão quanto
   * à TROCA DE EMPRESA, que não passa por `SessionService.clear()`. Sem isto a
   * empresa nova abre mostrando as multas da anterior (FIX-0272).
   */
  reset(): void {
    this._items.set([]);
    this._page.set(0);
    this._size.set(20);
    this._total.set(0);
    this._loading.set(false);
    this._error.set(null);
  }

  list(filters: FineFilters = {}): Observable<PagedResponse<FineListItem>> {
    this._loading.set(true);
    this._error.set(null);

    return this.http.get<PagedResponse<FineListItem>>(BASE, { params: listParams(filters) }).pipe(
      tap((res) => {
        this._items.set(res.content ?? []);
        this._page.set(res.page ?? 0);
        this._size.set(res.size ?? 20);
        this._total.set(res.total ?? 0);
      }),
      catchError((err: HttpErrorResponse) => {
        this._error.set('Não foi possível carregar as multas.');
        return throwError(() => err);
      }),
      finalize(() => this._loading.set(false)),
    );
  }

  /**
   * FEAT-0596 — a mesma listagem SEM escrever no estado da página Multas: as seções
   * "Multas do período" (aluguel) e "Multas" (motorista) consultam por aqui, senão
   * abrir um aluguel trocaria a lista que o usuário deixou filtrada.
   */
  query(filters: FineFilters, context?: HttpContext): Observable<PagedResponse<FineListItem>> {
    return this.http.get<PagedResponse<FineListItem>>(BASE, { params: listParams(filters), context });
  }

  /** FEAT-0592 — aluguel + motorista com o carro no instante da infração (pré-seleção do form). */
  rentalSuggestion(vehicleId: string, at: string): Observable<FineRentalSuggestion> {
    const params = new HttpParams().set('vehicleId', vehicleId).set('at', at);
    return this.http.get<FineRentalSuggestion>(`${BASE}/rental-suggestion`, { params });
  }

  /**
   * FEAT-0652 — os números da empresa inteira para os cards do topo (`GET /fines/summary`).
   * Não escreve no estado da lista: quem chama decide o que mostrar na falha.
   */
  summary(context?: HttpContext): Observable<FineSummary> {
    return this.http.get<FineSummary>(`${BASE}/summary`, { context });
  }

  getOne(id: string, context?: HttpContext): Observable<Fine> {
    return this.http.get<Fine>(`${BASE}/${id}`, { context });
  }

  // As escritas saem com `ownedErrors()`: a tela que manda mostra a falha no próprio aviso, e o
  // toast genérico por cima dele diria outra coisa. `remove` recebe o contexto de quem chama.
  create(payload: CreateFineRequest): Observable<Fine> {
    return this.http.post<Fine>(BASE, payload, { context: ownedErrors() });
  }

  update(id: string, payload: UpdateFineRequest): Observable<Fine> {
    return this.http.put<Fine>(`${BASE}/${id}`, payload, { context: ownedErrors() });
  }

  remove(id: string, context?: HttpContext): Observable<void> {
    return this.http.delete(`${BASE}/${id}`, { responseType: 'text', context }).pipe(
      map(() => void 0),
      tap(() => this._items.update((list) => list.filter((f) => f.id !== id))),
    );
  }

  pay(id: string, payload: PayFineRequest = {}): Observable<Fine> {
    return this.http.post<Fine>(`${BASE}/${id}/pay`, payload, { context: ownedErrors() });
  }

  /**
   * FEAT-0657 — "Quem assume a multa": Locadora, Proprietário ou Motorista, e com Motorista a
   * cobrança Pix opcional. Repetir o mesmo pedido não cria segunda cobrança (o back-end é
   * idempotente); uma cobrança viva recusa trocar para Locadora ou Proprietário.
   */
  decideResponsibility(id: string, payload: DecideFineResponsibilityRequest): Observable<Fine> {
    return this.http.put<Fine>(`${BASE}/${id}/responsibility`, payload, { context: ownedErrors() });
  }
}

/** Query string do `GET /v1/fines`; só manda o que foi pedido. */
function listParams(filters: FineFilters): HttpParams {
  let params = new HttpParams();
  if (filters.vehicleId) params = params.set('vehicleId', filters.vehicleId);
  if (filters.driverId) params = params.set('driverId', filters.driverId);
  if (filters.rentalId) params = params.set('rentalId', filters.rentalId);
  if (filters.status) params = params.set('status', filters.status);
  if (filters.source) params = params.set('source', filters.source);
  if (filters.severity) params = params.set('severity', filters.severity);
  if (filters.responsibilityPending !== undefined) {
    params = params.set('responsibilityPending', String(filters.responsibilityPending));
  }
  if (filters.paidBy) params = params.set('paidBy', filters.paidBy);
  if (filters.dueWithinDays !== undefined) params = params.set('dueWithinDays', String(filters.dueWithinDays));
  const q = filters.q?.trim().slice(0, FINE_QUERY_MAX);
  if (q) params = params.set('q', q);
  if (filters.from) params = params.set('from', filters.from);
  if (filters.to) params = params.set('to', filters.to);
  if (filters.sort) params = params.set('sort', filters.sort);
  if (filters.page !== undefined) params = params.set('page', String(filters.page));
  if (filters.size !== undefined) params = params.set('size', String(filters.size));
  return params;
}
