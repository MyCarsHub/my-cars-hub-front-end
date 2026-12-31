import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { DestroyRef, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Observable, catchError, finalize, map, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { PagedResponse } from '../types/paged.types';
import {
  MarkAllReadResult,
  NotificationCategory,
  NotificationItem,
  UnreadCount,
} from '../types/notification-feed.types';
import { OWNED_HTTP_ERRORS } from './http-errors.context';
import { SessionService } from './session.service';
import { TenantResetRegistry } from './tenant-reset.registry';

const BASE = `${environment.apiUrl}/notifications`;

/**
 * O sino mostra e conta só eventos de verdade (FEAT-0692/0693): lembrete de vencimento mora no
 * painel Vencimentos e nunca entra na lista nem no contador.
 */
export const BELL_CATEGORY: NotificationCategory = 'EVENT';

/**
 * Does the server answer `/v1/notifications` to who is in the session? The driver's list of routes
 * (`DriverReadScopePolicy`) does not have it, so each call is a 403: he has no bell and nobody asks.
 */
export function hasNotifications(session: SessionService): boolean {
  return session.getCompanyRoleFromToken() !== 'DRIVER';
}

/** Intervalo do polling do contador de não lidas. */
const POLL_INTERVAL_MS = 60_000;

/**
 * Feed de notificações persistidas (sino do header + `/alertas`).
 *
 * NÃO é o barramento de toasts (`notification.service.ts`) — são conceitos
 * diferentes e não devem ser fundidos.
 *
 * Contrato importante: `PATCH /read-all` devolve a quantidade de linhas
 * marcadas AGORA, não o restante — depois dele o não-lidas é sempre 0.
 * Por isso o contador é zerado localmente, e nunca alimentado com `count`.
 *
 * O estado de leitura é **por usuário**, não por empresa: dois membros da mesma
 * company têm sinos independentes. Por isso o cache é invalidado tanto na troca
 * de empresa quanto na troca de usuário (`syncTenant()`), e nunca compartilhado
 * entre sessões na mesma aba.
 *
 * O contador nunca é atualizado de forma otimista: só depois do 2xx.
 */
@Injectable({ providedIn: 'root' })
export class NotificationFeedService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly _items = signal<NotificationItem[]>([]);
  private readonly _page = signal(0);
  private readonly _size = signal(10);
  private readonly _total = signal(0);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _unreadCount = signal(0);

  readonly items = this._items.asReadonly();
  readonly page = this._page.asReadonly();
  readonly size = this._size.asReadonly();
  readonly total = this._total.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly unreadCount = this._unreadCount.asReadonly();

  /** Últimos parâmetros de `list()` — usados para recarregar após mutações. */
  private lastUnreadOnly = false;

  /** Quantos pediram o contador e ainda estão na tela. */
  private pollers = 0;
  private pollHandle: ReturnType<typeof setInterval> | null = null;
  private visibilityListener: (() => void) | null = null;

  /**
   * Empresa e usuário donos dos dados atualmente em cache. Serviço root
   * sobrevive à troca de tenant (que só navega, sem destruir o AppShell), então
   * guardamos os ids para detectar a troca em `syncTenant()`. O usuário entra
   * na chave porque o estado de leitura é por usuário: o não-lidas de quem
   * estava logado antes não pode ser reaproveitado por quem entrou depois.
   */
  private cachedCompanyId: string | null = null;
  private cachedUserId: string | null = null;

  constructor() {
    // Troca de empresa e fim de sessao zeram este cache (FIX-0272).
    inject(TenantResetRegistry).register(() => this.reset());
    // Serviço root: o DestroyRef do injector raiz morre junto com a aplicação,
    // então o interval e o listener não vazam entre testes/SSR.
    inject(DestroyRef).onDestroy(() => this.stopPolling());
    this.cachedCompanyId = this.session.getItem('selectedCompanyId');
    this.cachedUserId = this.session.getItem('id');
  }

  /**
   * Zera o cache para o estado inicial. Obrigatório no logout: o serviço é
   * `providedIn: 'root'` e sobrevive ao `sessionStorage.clear()`, então sem
   * isso o próximo usuário logado na MESMA aba veria os títulos (que carregam
   * placa/nome) do usuário anterior enquanto o primeiro fetch não volta.
   */
  reset(): void {
    this._items.set([]);
    this._page.set(0);
    this._size.set(10);
    this._total.set(0);
    this._loading.set(false);
    this._error.set(null);
    this._unreadCount.set(0);
    this.lastUnreadOnly = false;
    this.cachedCompanyId = this.session.getItem('selectedCompanyId');
    this.cachedUserId = this.session.getItem('id');
  }

  /**
   * Reconcilia o cache com a empresa E o usuário da sessão. Idempotente: só
   * age quando algum dos dois realmente mudou, e então zera o cache e dispara
   * um tick imediato em vez de esperar até 60s pelo próximo poll.
   *
   * O usuário conta porque `read` / `unread-count` são por usuário: reaproveitar
   * o contador do anterior mostraria o sino de outra pessoa.
   */
  syncTenant(): void {
    const companyId = this.session.getItem('selectedCompanyId');
    const userId = this.session.getItem('id');
    if (companyId === this.cachedCompanyId && userId === this.cachedUserId) return;
    this.reset();
    this.cachedCompanyId = companyId;
    this.cachedUserId = userId;
    this.tickUnreadCount();
  }

  /** `GET /v1/notifications?category=EVENT`. */
  list(unreadOnly = false, page = 0, size = 10): Observable<PagedResponse<NotificationItem>> {
    this._loading.set(true);
    this._error.set(null);
    this.lastUnreadOnly = unreadOnly;

    let params = new HttpParams()
      .set('page', String(page))
      .set('size', String(size))
      .set('category', BELL_CATEGORY);
    if (unreadOnly) params = params.set('unreadOnly', 'true');

    return this.http.get<PagedResponse<NotificationItem>>(BASE, { params }).pipe(
      tap((res) => {
        this._items.set(res.content ?? []);
        this._page.set(res.page ?? 0);
        this._size.set(res.size ?? size);
        this._total.set(res.total ?? 0);
      }),
      catchError((err: HttpErrorResponse) => {
        this._error.set('Não foi possível carregar as notificações.');
        return throwError(() => err);
      }),
      finalize(() => this._loading.set(false)),
    );
  }

  /**
   * `GET /v1/notifications/unread-count?category=EVENT`: lembretes nunca contam no sino.
   *
   * Roda sozinho, de 60 em 60s e no instante em que a aba volta a ficar visível,
   * inclusive quando o Android devolve a página depois da galeria de fotos. Nada
   * ali foi pedido pelo usuário, então falha de rede não vira "Sem conexão com o
   * servidor.": o próximo tick corrige o contador. O `error` vazio de quem assina
   * não resolveria, porque o `errorInterceptor` toasta antes de chegar nele.
   *
   * `OWNED_HTTP_ERRORS`, não `SILENT_HTTP_ERRORS`: este desligaria também o desvio
   * de sessão, e o poll é justamente o que tira da tela uma aba com token vencido
   * (e encerra a impersonação expirada).
   */
  refreshUnreadCount(): Observable<UnreadCount> {
    return this.http
      .get<UnreadCount>(`${BASE}/unread-count`, {
        params: new HttpParams().set('category', BELL_CATEGORY),
        context: new HttpContext().set(OWNED_HTTP_ERRORS, true),
      })
      .pipe(tap((res) => this._unreadCount.set(res?.count ?? 0)));
  }

  /**
   * `PATCH /v1/notifications/{id}/read` → 204, marcando para o usuário do
   * token. Decrementa o contador só depois do 2xx e recarrega a lista com os
   * últimos filtros.
   *
   * Remarcar algo que o usuário já leu responde sucesso (não 404) e NÃO renova
   * a data de leitura — só id de outra empresa dá 404. Por isso a chamada é
   * segura de repetir e não precisa de guarda otimista.
   */
  markRead(id: string): Observable<void> {
    return this.http.patch(`${BASE}/${id}/read`, {}, { responseType: 'text' }).pipe(
      map(() => void 0),
      tap(() => {
        this._unreadCount.update((c) => Math.max(0, c - 1));
        this._items.update((list) => list.map((it) => (it.id === id ? { ...it, read: true } : it)));
        this.reloadCurrent();
      }),
    );
  }

  /**
   * `PATCH /v1/notifications/read-all`. O `count` devolvido são as linhas
   * marcadas agora PARA ESTE USUÁRIO — não o total da empresa e não o restante.
   * Depois dele o não-lidas do usuário é sempre 0, então zeramos localmente.
   *
   * Com `category=EVENT`: marca só os eventos do sino, nunca os lembretes de vencimento.
   */
  markAllRead(): Observable<MarkAllReadResult> {
    const params = new HttpParams().set('category', BELL_CATEGORY);
    return this.http.patch<MarkAllReadResult>(`${BASE}/read-all`, {}, { params }).pipe(
      tap(() => {
        this._unreadCount.set(0);
        this._items.update((list) => list.map((it) => ({ ...it, read: true })));
        this.reloadCurrent();
      }),
    );
  }

  /**
   * Liga o polling do contador. Idempotente — chame no `ngOnInit` do sino.
   * Não roda em SSR, não roda com a aba escondida e não roda sem token.
   */
  startPolling(): void {
    this.pollers++;
    if (!isPlatformBrowser(this.platformId) || this.pollHandle !== null) return;

    this.tickUnreadCount();
    this.pollHandle = setInterval(() => this.tickUnreadCount(), POLL_INTERVAL_MS);

    // Voltar pra aba deve refletir o estado atual sem esperar o próximo tick.
    this.visibilityListener = () => {
      if (!document.hidden) this.tickUnreadCount();
    };
    document.addEventListener('visibilitychange', this.visibilityListener);
  }

  /** Para quando o ÚLTIMO que pediu sai: no visual novo cada página monta o próprio sino. */
  stopPolling(): void {
    this.pollers = Math.max(0, this.pollers - 1);
    if (this.pollers > 0) return;
    if (this.pollHandle !== null) {
      clearInterval(this.pollHandle);
      this.pollHandle = null;
    }
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
    }
    this.visibilityListener = null;
  }

  private tickUnreadCount(): void {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!this.session.getToken() || !hasNotifications(this.session)) return;
    this.refreshUnreadCount().subscribe({ error: () => void 0 });
  }

  /**
   * Recarrega a página atual do feed após uma mutação. O observable do HTTP
   * completa sozinho, então não há inscrição pendente para limpar.
   */
  private reloadCurrent(): void {
    this.list(this.lastUnreadOnly, this._page(), this._size()).subscribe({
      error: () => void 0,
    });
  }
}
