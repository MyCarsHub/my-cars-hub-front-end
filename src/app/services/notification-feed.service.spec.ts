import { TestBed } from '@angular/core/testing';
import {
  HttpClient,
  HttpErrorResponse,
  HttpParams,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from './api-error.service';
import { errorInterceptor } from './error.interceptor';
import { ImpersonationService } from './impersonation.service';
import { NotificationFeedService } from './notification-feed.service';
import { NotificationService } from './notification.service';
import { SessionService } from './session.service';
import type { NotificationItem } from '../types/notification-feed.types';

/**
 * Cobre o feed persistido do sino:
 *  - polling: start idempotente, tick imediato, intervalo de 60s, stop e
 *    limpeza via DestroyRef;
 *  - o polling não roda em SSR, com a aba escondida ou sem token;
 *  - `visibilitychange` traz o contador de volta ao voltar pra aba;
 *  - `markRead` decrementa (sem passar de 0) e `markAllRead` ZERA — nunca usa
 *    o `count` devolvido, que são as linhas marcadas AGORA;
 *  - as mutações recarregam a página atual com os últimos filtros.
 */
describe('NotificationFeedService', () => {
  const item: NotificationItem = {
    id: 'n-1',
    type: 'CNH_DUE_SOON',
    typeLabel: 'CNH',
    severity: 'DANGER',
    title: 'CNH de João vence em 3 dias',
    message: 'Renove a habilitação.',
    entityType: 'DRIVER',
    entityId: 'd-1',
    dueDate: '2026-08-01',
    actionUrl: '/motoristas/d-1',
    read: false,
    createdAt: '2026-07-29T10:00:00Z',
  };

  const page = (content: NotificationItem[]) => ({
    content,
    page: 0,
    size: 10,
    total: content.length,
  });

  let httpGet: ReturnType<typeof vi.fn>;
  let httpPatch: ReturnType<typeof vi.fn>;
  let getToken: ReturnType<typeof vi.fn>;
  let getItem: ReturnType<typeof vi.fn>;
  let role: string | null;
  let sessionStore: Record<string, string>;
  let unreadCountResponse: number;
  let hidden: boolean;

  function isUnreadCountUrl(url: unknown): boolean {
    return String(url).endsWith('/unread-count');
  }

  function unreadCountCalls(): number {
    return httpGet.mock.calls.filter((c) => isUnreadCountUrl(c[0])).length;
  }

  function listCalls(): unknown[][] {
    return httpGet.mock.calls.filter((c) => !isUnreadCountUrl(c[0]));
  }

  function create(platform: 'browser' | 'server' = 'browser'): NotificationFeedService {
    TestBed.configureTestingModule({
      providers: [
        NotificationFeedService,
        { provide: PLATFORM_ID, useValue: platform },
        { provide: HttpClient, useValue: { get: httpGet, patch: httpPatch } },
        { provide: SessionService, useValue: { getToken, getItem, getCompanyRoleFromToken: () => role } },
      ],
    });
    return TestBed.inject(NotificationFeedService);
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    vi.useFakeTimers();

    hidden = false;
    unreadCountResponse = 3;
    getToken = vi.fn(() => 'jwt-token');
    role = 'OWNER';
    sessionStore = { selectedCompanyId: 'company-a', id: 'user-a' };
    getItem = vi.fn((key: string) => sessionStore[key] ?? null);
    httpPatch = vi.fn(() => of(''));
    httpGet = vi.fn((url: string) =>
      isUnreadCountUrl(url) ? of({ count: unreadCountResponse }) : of(page([item])),
    );

    // `document.hidden` é readonly em jsdom — sobrescrito por teste e removido
    // depois para não vazar para outras suítes.
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    delete (document as unknown as Record<string, unknown>)['hidden'];
  });

  describe('só eventos de verdade (FEAT-0693)', () => {
    it('o contador do sino vem de unread-count?category=EVENT: lembrete nunca conta', () => {
      const service = create();
      service.refreshUnreadCount().subscribe();

      const call = httpGet.mock.calls.find((c) => isUnreadCountUrl(c[0]));
      const options = call?.[1] as { params?: HttpParams };
      expect(options.params?.get('category')).toBe('EVENT');
      expect(service.unreadCount()).toBe(3);
    });

    it('o polling também pede só eventos', () => {
      const service = create();
      service.startPolling();

      const calls = httpGet.mock.calls.filter((c) => isUnreadCountUrl(c[0]));
      expect(calls.length).toBeGreaterThan(0);
      for (const c of calls) {
        expect((c[1] as { params?: HttpParams }).params?.get('category')).toBe('EVENT');
      }
      service.stopPolling();
    });

    it('"Marcar todas como lidas" manda category=EVENT: lembrete não é marcado', () => {
      const service = create();
      service.markAllRead().subscribe();

      const call = httpPatch.mock.calls.find((c) => String(c[0]).endsWith('/read-all'));
      expect((call?.[2] as { params?: HttpParams }).params?.get('category')).toBe('EVENT');
    });

    it('a lista do sino pede category=EVENT', () => {
      const service = create();
      service.list().subscribe();

      const options = listCalls().at(-1)?.[1] as { params: HttpParams };
      expect(options.params.get('category')).toBe('EVENT');
    });
  });

  describe('list', () => {
    it('envia page/size e só manda unreadOnly quando pedido', () => {
      const service = create();

      service.list().subscribe();
      let params = listCalls().at(-1)?.[1] as { params: HttpParams };
      expect(params.params.get('page')).toBe('0');
      expect(params.params.get('size')).toBe('10');
      expect(params.params.get('unreadOnly')).toBeNull();

      service.list(true, 2, 25).subscribe();
      params = listCalls().at(-1)?.[1] as { params: HttpParams };
      expect(params.params.get('page')).toBe('2');
      expect(params.params.get('size')).toBe('25');
      expect(params.params.get('unreadOnly')).toBe('true');
    });

    it('publica a página nos signals e baixa o loading', () => {
      const service = create();
      service.list().subscribe();

      expect(service.items()).toEqual([item]);
      expect(service.total()).toBe(1);
      expect(service.loading()).toBe(false);
      expect(service.error()).toBeNull();
    });

    it('grava a mensagem de erro e reemite a falha', () => {
      const service = create();
      httpGet.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 500, statusText: 'Server Error' })),
      );

      const onError = vi.fn();
      service.list().subscribe({ error: onError });

      expect(service.error()).toBe('Não foi possível carregar as notificações.');
      expect(onError).toHaveBeenCalledTimes(1);
      expect(service.loading()).toBe(false);
    });
  });

  describe('contador de não lidas', () => {
    it('refreshUnreadCount alimenta o signal e trata resposta vazia como 0', () => {
      const service = create();

      service.refreshUnreadCount().subscribe();
      expect(service.unreadCount()).toBe(3);

      httpGet.mockReturnValue(of(null));
      service.refreshUnreadCount().subscribe();
      expect(service.unreadCount()).toBe(0);
    });

    it('markRead decrementa em 1, marca o item como lido e recarrega a lista', () => {
      const service = create();
      service.refreshUnreadCount().subscribe();
      service.list(true).subscribe();
      const listsBefore = listCalls().length;

      service.markRead('n-1').subscribe();

      expect(httpPatch.mock.calls[0][0]).toContain('/notifications/n-1/read');
      expect(service.unreadCount()).toBe(2);
      // Recarrega mantendo o último filtro (`unreadOnly=true`).
      expect(listCalls().length).toBe(listsBefore + 1);
      const params = listCalls().at(-1)?.[1] as { params: HttpParams };
      expect(params.params.get('unreadOnly')).toBe('true');
    });

    it('markRead nunca leva o contador abaixo de zero', () => {
      const service = create();
      unreadCountResponse = 0;
      service.refreshUnreadCount().subscribe();

      service.markRead('n-1').subscribe();

      expect(service.unreadCount()).toBe(0);
    });

    it('markAllRead ZERA o contador em vez de usar o count devolvido', () => {
      const service = create();
      service.refreshUnreadCount().subscribe();
      service.list().subscribe();
      const listsBefore = listCalls().length;
      httpPatch.mockReturnValue(of({ count: 7 }));

      service.markAllRead().subscribe();

      expect(httpPatch.mock.calls.at(-1)?.[0]).toContain('/notifications/read-all');
      expect(service.unreadCount()).toBe(0);
      expect(listCalls().length).toBe(listsBefore + 1);
    });

    it('não mexe no contador quando a mutação falha', () => {
      const service = create();
      service.refreshUnreadCount().subscribe();
      httpPatch.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 500, statusText: 'Server Error' })),
      );

      service.markRead('n-1').subscribe({ error: () => void 0 });

      expect(service.unreadCount()).toBe(3);
    });
  });

  describe('polling', () => {
    it('faz um tick imediato e repete a cada 60s', () => {
      const service = create();

      service.startPolling();
      expect(unreadCountCalls()).toBe(1);

      vi.advanceTimersByTime(60_000);
      expect(unreadCountCalls()).toBe(2);

      vi.advanceTimersByTime(120_000);
      expect(unreadCountCalls()).toBe(4);
      expect(service.unreadCount()).toBe(3);
    });

    it('é idempotente — chamar de novo não cria um segundo interval', () => {
      const service = create();

      service.startPolling();
      service.startPolling();
      expect(unreadCountCalls()).toBe(1);

      vi.advanceTimersByTime(60_000);
      expect(unreadCountCalls()).toBe(2);
    });

    it('stopPolling encerra o interval e o listener de visibilidade', () => {
      const service = create();
      const removeSpy = vi.spyOn(document, 'removeEventListener');

      service.startPolling();
      service.stopPolling();
      vi.advanceTimersByTime(180_000);

      expect(unreadCountCalls()).toBe(1);
      expect(removeSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));

      // Depois do stop, `visibilitychange` não pode mais disparar nada.
      document.dispatchEvent(new Event('visibilitychange'));
      expect(unreadCountCalls()).toBe(1);
      removeSpy.mockRestore();
    });

    it('não roda em SSR', () => {
      const service = create('server');

      service.startPolling();
      vi.advanceTimersByTime(180_000);

      expect(unreadCountCalls()).toBe(0);
      expect(service.unreadCount()).toBe(0);
    });

    it('pula o tick com a aba escondida e volta ao reaparecer', () => {
      const service = create();
      hidden = true;

      service.startPolling();
      vi.advanceTimersByTime(120_000);
      expect(unreadCountCalls()).toBe(0);

      hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));

      expect(unreadCountCalls()).toBe(1);
      expect(service.unreadCount()).toBe(3);
    });

    it('não faz o tick sem token na sessão', () => {
      const service = create();
      getToken.mockReturnValue(null);

      service.startPolling();
      vi.advanceTimersByTime(120_000);

      expect(unreadCountCalls()).toBe(0);
    });

    // `/v1/notifications` is not in the driver's list of the server: every call is a 403.
    it('never asks for a driver, and starts to ask when the role of the session changes', () => {
      const service = create();
      role = 'DRIVER';
      service.startPolling();
      vi.advanceTimersByTime(120_000);
      expect(unreadCountCalls()).toBe(0);

      role = 'MANAGER';
      vi.advanceTimersByTime(60_000);
      expect(unreadCountCalls()).toBe(1);
    });

    it.each(['OWNER', 'MANAGER', 'STAFF', null])('keeps asking for role %s', (who) => {
      const service = create();
      role = who;
      service.startPolling();
      expect(unreadCountCalls()).toBe(1);
    });

    it('engole falhas do tick sem quebrar o polling', () => {
      const service = create();
      httpGet.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' })),
      );

      expect(() => {
        service.startPolling();
        vi.advanceTimersByTime(60_000);
      }).not.toThrow();
      expect(unreadCountCalls()).toBe(2);
    });

    it('o polling parado no logout não volta sozinho', () => {
      const service = create();
      service.startPolling();
      expect(unreadCountCalls()).toBe(1);

      service.stopPolling();
      service.reset();
      vi.advanceTimersByTime(300_000);

      expect(unreadCountCalls()).toBe(1);
      expect(service.unreadCount()).toBe(0);
    });

    it('o DestroyRef do injector para o polling ao destruir a aplicação', () => {
      const service = create();
      service.startPolling();
      expect(unreadCountCalls()).toBe(1);

      TestBed.resetTestingModule();
      vi.advanceTimersByTime(180_000);

      expect(unreadCountCalls()).toBe(1);
    });
  });

  /**
   * O serviço é root e o logout NÃO recarrega a página: sem `reset()` o próximo
   * usuário da mesma aba veria os títulos (que carregam placa/nome) do anterior.
   */
  describe('reset', () => {
    it('devolve todos os signals ao estado inicial', () => {
      const service = create();
      service.list(true, 2, 25).subscribe();
      service.refreshUnreadCount().subscribe();

      expect(service.items()).toEqual([item]);
      expect(service.unreadCount()).toBe(3);

      service.reset();

      expect(service.items()).toEqual([]);
      expect(service.unreadCount()).toBe(0);
      expect(service.page()).toBe(0);
      expect(service.size()).toBe(10);
      expect(service.total()).toBe(0);
      expect(service.loading()).toBe(false);
      expect(service.error()).toBeNull();
    });

    it('esquece o último filtro — o próximo reload não vaza `unreadOnly` da sessão anterior', () => {
      const service = create();
      service.list(true).subscribe();

      service.reset();
      service.markRead('n-1').subscribe();

      const params = listCalls().at(-1)?.[1] as { params: HttpParams };
      expect(params.params.get('unreadOnly')).toBeNull();
    });

    it('limpa a mensagem de erro herdada da sessão anterior', () => {
      const service = create();
      httpGet.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 500, statusText: 'Server Error' })),
      );
      service.list().subscribe({ error: () => void 0 });
      expect(service.error()).not.toBeNull();

      service.reset();

      expect(service.error()).toBeNull();
    });
  });

  /**
   * O estado de leitura é POR USUÁRIO: `markRead` e `markAllRead` valem para o
   * dono do token, e dois membros da mesma empresa têm sinos independentes.
   */
  describe('leitura por usuário', () => {
    it('markRead marca só o item pedido e decrementa o contador do usuário atual', () => {
      const service = create();
      service.refreshUnreadCount().subscribe();
      service.list().subscribe();
      expect(service.unreadCount()).toBe(3);

      service.markRead('n-1').subscribe();

      expect(String(httpPatch.mock.calls[0][0])).toContain('/notifications/n-1/read');
      expect(service.unreadCount()).toBe(2);
    });

    /**
     * Remarcar algo já lido responde sucesso (não 404) e não renova a data —
     * então repetir a chamada não pode empurrar o contador para negativo.
     */
    it('remarcar um item já lido não derruba o contador abaixo de zero', () => {
      const service = create();
      service.refreshUnreadCount().subscribe();

      service.markRead('n-1').subscribe();
      service.markRead('n-1').subscribe();
      service.markRead('n-1').subscribe();
      service.markRead('n-1').subscribe();

      expect(service.unreadCount()).toBe(0);
    });

    it('markAllRead zera o contador do usuário e ignora o count devolvido', () => {
      const service = create();
      service.refreshUnreadCount().subscribe();
      service.list().subscribe();
      // 7 são as linhas marcadas AGORA para ESTE usuário, não o que sobrou.
      httpPatch.mockReturnValueOnce(of({ count: 7 }));
      const listsBefore = listCalls().length;

      service.markAllRead().subscribe();

      expect(String(httpPatch.mock.calls.at(-1)?.[0])).toContain('/notifications/read-all');
      expect(service.unreadCount()).toBe(0);
      // A lista é recarregada do servidor — a verdade do `read` é do backend.
      expect(listCalls().length).toBe(listsBefore + 1);
    });
  });

  /**
   * A troca de empresa só navega — o AppShell e o sino não são destruídos, então
   * sem `syncTenant()` o contador da empresa A sobreviveria até 60s sob a B.
   * Pelo mesmo motivo o USUÁRIO entra na chave: leitura é por usuário, e o
   * logout/login na mesma aba não recria o serviço root.
   */
  describe('syncTenant', () => {
    it('zera o cache e faz um tick imediato quando a empresa muda', () => {
      const service = create();
      service.startPolling();
      service.list().subscribe();
      expect(service.items()).toEqual([item]);
      expect(service.unreadCount()).toBe(3);
      const ticksBefore = unreadCountCalls();

      sessionStore['selectedCompanyId'] = 'company-b';
      unreadCountResponse = 1;
      service.syncTenant();

      // Refetch imediato: não espera o próximo poll de 60s.
      expect(unreadCountCalls()).toBe(ticksBefore + 1);
      expect(service.items()).toEqual([]);
      expect(service.unreadCount()).toBe(1);
    });

    /**
     * Leitura é por usuário: logout/login na mesma aba não recria o serviço
     * root, então sem esta invalidação o sino do usuário B mostraria o
     * não-lidas do usuário A — mesma empresa, contadores diferentes.
     */
    it('zera o cache e faz um tick imediato quando o USUÁRIO muda, na mesma empresa', () => {
      const service = create();
      service.startPolling();
      service.list().subscribe();
      expect(service.unreadCount()).toBe(3);
      const ticksBefore = unreadCountCalls();

      sessionStore['id'] = 'user-b';
      unreadCountResponse = 0;
      service.syncTenant();

      expect(unreadCountCalls()).toBe(ticksBefore + 1);
      expect(service.items()).toEqual([]);
      expect(service.unreadCount()).toBe(0);
    });

    it('é no-op quando empresa e usuário não mudaram', () => {
      const service = create();
      service.startPolling();
      service.list().subscribe();
      const ticksBefore = unreadCountCalls();

      service.syncTenant();
      service.syncTenant();

      expect(unreadCountCalls()).toBe(ticksBefore);
      expect(service.items()).toEqual([item]);
    });

    it('não vaza a empresa antiga quando `startPolling` já está ativo', () => {
      const service = create();
      service.startPolling();
      expect(service.unreadCount()).toBe(3);

      sessionStore['selectedCompanyId'] = 'company-b';
      unreadCountResponse = 0;
      service.syncTenant();

      expect(service.unreadCount()).toBe(0);
      // O interval original continua vivo (start é idempotente, não recria).
      unreadCountResponse = 5;
      vi.advanceTimersByTime(60_000);
      expect(service.unreadCount()).toBe(5);
    });
  });
});

/**
 * O poll passando pelo `errorInterceptor` REAL. Ninguém pediu esta chamada: ela
 * roda sozinha e no instante em que o Android devolve a página depois da galeria.
 * Falha de rede ali não pode acusar o usuário de um erro. Com HTTP mockado este
 * arquivo não veria o toast, porque ele nasce no interceptor, antes do `error` de
 * quem assina. Por isso este bloco tem HTTP e interceptor de verdade.
 */
describe('NotificationFeedService — o poll diante do errorInterceptor', () => {
  let notifyError: ReturnType<typeof vi.fn>;
  let notifyWarning: ReturnType<typeof vi.fn>;
  let sessionClear: ReturnType<typeof vi.fn>;
  let routerNavigate: ReturnType<typeof vi.fn>;
  let scheduleSafetyNet: ReturnType<typeof vi.fn>;
  let http: HttpTestingController;
  let service: NotificationFeedService;

  const unreadRequest = (): TestRequest =>
    http.expectOne((req) => req.url.endsWith('/unread-count'));

  const networkFailure = (req: TestRequest): void => req.error(new ProgressEvent('error'));

  beforeEach(() => {
    notifyError = vi.fn();
    notifyWarning = vi.fn();
    sessionClear = vi.fn();
    routerNavigate = vi.fn();
    scheduleSafetyNet = vi.fn();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        {
          provide: SessionService,
          // Sessão vencida cai por `clearForExpiry` (mantém rascunhos); o "Sair" é `clear`.
          useValue: { getToken: () => 'token', getItem: () => null, getCompanyRoleFromToken: () => 'OWNER', clear: vi.fn(), clearForExpiry: sessionClear },
        },
        { provide: Router, useValue: { navigate: routerNavigate } },
        { provide: ApiErrorService, useValue: { scheduleSafetyNet, claim: vi.fn() } },
        { provide: ImpersonationService, useValue: { active: () => false, expire: vi.fn() } },
        {
          provide: NotificationService,
          useValue: { error: notifyError, warning: notifyWarning, info: vi.fn(), success: vi.fn() },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(NotificationFeedService);
  });

  afterEach(() => {
    service.stopPolling();
    http.verify();
  });

  it('status 0 no tick de abertura não vira toast', () => {
    service.startPolling();

    networkFailure(unreadRequest());

    expect(notifyError).not.toHaveBeenCalled();
    expect(notifyWarning).not.toHaveBeenCalled();
  });

  it('status 0 ao voltar da galeria (a aba fica visível de novo) não vira toast', () => {
    service.startPolling();
    unreadRequest().flush({ count: 2 });

    document.dispatchEvent(new Event('visibilitychange'));
    networkFailure(unreadRequest());

    expect(notifyError).not.toHaveBeenCalled();
    // E o contador que já estava na tela continua lá até o próximo tick.
    expect(service.unreadCount()).toBe(2);
  });

  it.each([403, 503])('status %s no poll também não vira toast', (status) => {
    service.startPolling();

    unreadRequest().flush({}, { status, statusText: 'x' });

    expect(notifyError).not.toHaveBeenCalled();
    expect(notifyWarning).not.toHaveBeenCalled();
    expect(scheduleSafetyNet).not.toHaveBeenCalled();
  });

  it('401 no poll continua derrubando a sessão vencida', () => {
    service.startPolling();

    unreadRequest().flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(sessionClear).toHaveBeenCalledTimes(1);
    expect(routerNavigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
  });

  it('status 0 numa ação do usuário (abrir o feed) CONTINUA avisando', () => {
    service.list().subscribe({ error: () => undefined });

    networkFailure(http.expectOne((req) => req.url.endsWith('/notifications')));

    expect(notifyError).toHaveBeenCalledWith('Sem conexão com o servidor.');
  });
});
