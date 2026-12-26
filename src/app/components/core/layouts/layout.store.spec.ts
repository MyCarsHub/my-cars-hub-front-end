import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { PLATFORM_ID } from '@angular/core';
import { type Event, NavigationEnd, Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LayoutStore, type Tenant } from './layout.store';
import { SessionService } from '../../../services/session.service';
import { SessionResetRegistry } from '../../../services/session-reset.registry';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { NotificationService } from '../../../services/notification.service';
import { BillingAccessService } from '../../../services/billing-access.service';
import { DriverService } from '../../../services/driver.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { MembershipsService } from '../../../services/memberships.service';
import { IMPERSONATION_STATE_KEY } from '../../../services/impersonation.context';
import { environment } from '../../../../environments/environment';

/** What the router says when a page opened; the trip of a company switch ends on it. */
const routerEvents = new Subject<Event>();
const opened = () => routerEvents.next(new NavigationEnd(1, '/dashboard', '/dashboard'));

/** Pivot, home and the unlock: a chain of promises, with no timer (some blocks fake the clock). */
async function tripEnded(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

/**
 * CRÍTICO: a troca de empresa só navega para `/dashboard` — o AppShell (e o
 * sino dentro dele) NÃO é destruído, e `startPolling` é idempotente. Sem o
 * `syncTenant()` o contador e os títulos da empresa A sobreviveriam sob a
 * empresa B por até 60s.
 */
describe('LayoutStore — troca de tenant', () => {
  const companies = [
    { companyId: 'company-a', companyName: 'Alpha', role: 'OWNER' },
    { companyId: 'company-b', companyName: 'Beta', role: 'MANAGER' },
  ];

  let store: Record<string, string>;
  let httpGet: ReturnType<typeof vi.fn>;
  let httpPost: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let unreadCountResponse: number;
  let layout: LayoutStore;
  let feed: NotificationFeedService;

  function unreadCountCalls(): number {
    return httpGet.mock.calls.filter((c) => String(c[0]).endsWith('/unread-count')).length;
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    vi.useFakeTimers();

    unreadCountResponse = 7;
    store = {
      token: 'jwt',
      userCompanies: JSON.stringify(companies),
      selectedCompanyId: 'company-a',
    };
    navigate = vi.fn(opened);
    // A troca passa pelo pivo ANTES do destino; sem este dobro o `.then` estoura.
    navigateByUrl = vi.fn(() => Promise.resolve(true));
    httpGet = vi.fn((url: string) =>
      String(url).endsWith('/unread-count')
        ? of({ count: unreadCountResponse })
        : of({
            content: [{ id: 'n-1', title: 'IPVA do ABC1D23 vence' }],
            page: 0,
            size: 10,
            total: 1,
          }),
    );
    httpPost = vi.fn(() => of({ token: 'jwt-da-company-b' }));

    TestBed.configureTestingModule({
      providers: [
        LayoutStore,
        NotificationFeedService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: Router, useValue: { navigate, navigateByUrl, events: routerEvents } },
        { provide: HttpClient, useValue: { get: httpGet, post: httpPost, patch: vi.fn() } },
        {
          provide: SessionService,
          useValue: {
            getItem: (key: string) => store[key] ?? null,
            setItem: (key: string, value: string) => {
              store[key] = value;
            },
            setToken: (token: string) => {
              store['token'] = token;
            },
            getToken: () => store['token'] ?? null,
            isOnboardingCompleted: () => true,
            getCompanyRoleFromToken: () => null,
            getCompanyIdFromToken: () => null,
          },
        },
      ],
    });

    layout = TestBed.inject(LayoutStore);
    feed = TestBed.inject(NotificationFeedService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('zera o contador da empresa anterior e refaz o fetch na hora', () => {
    feed.startPolling();
    feed.list().subscribe();
    expect(feed.unreadCount()).toBe(7);
    expect(feed.items()).toHaveLength(1);
    const ticksBefore = unreadCountCalls();

    unreadCountResponse = 2;
    layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' });

    // Refetch imediato — nada de esperar os 60s do próximo poll.
    expect(unreadCountCalls()).toBe(ticksBefore + 1);
    expect(feed.items()).toEqual([]);
    expect(feed.unreadCount()).toBe(2);
  });

  /**
   * Travessia A -> B de verdade: popula caches de raiz com dado da empresa A,
   * troca de empresa e exige que nada da A sobreviva. Antes do FIX-0272 este
   * caminho não passava por `SessionService.clear()` e NENHUM destes era
   * descartado — a empresa B abria com a frota, os motoristas e a decisão de
   * bloqueio da empresa A.
   */
  it('descarta os caches de raiz da empresa A ao entrar na empresa B', () => {
    const vehicles = TestBed.inject(VehiclesService);
    const drivers = TestBed.inject(DriverService);
    const billingAccess = TestBed.inject(BillingAccessService);

    vehicles.list().subscribe();
    drivers.list().subscribe();
    billingAccess.refresh().subscribe();
    expect(vehicles.items()).toHaveLength(1);
    expect(drivers.items()).toHaveLength(1);
    expect(billingAccess.loaded()).toBe(true);
    expect(billingAccess.status()).not.toBeNull();

    layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' });

    expect(vehicles.items()).toEqual([]);
    expect(vehicles.total()).toBe(0);
    expect(drivers.items()).toEqual([]);
    // `loaded` falso é o que obriga o guard a perguntar de novo PELA empresa B.
    expect(billingAccess.loaded()).toBe(false);
    expect(billingAccess.status()).toBeNull();
  });

  it('persiste a seleção e navega para o dashboard', async () => {
    layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' });

    expect(store['selectedCompanyId']).toBe('company-b');
    expect(store['selectedCompanyName']).toBe('Beta');
    expect(store['selectedRole']).toBe('MANAGER');
    expect(layout.selectedTenant().id).toBe('company-b');
    expect(layout.isTenantOpen()).toBe(false);
    // O destino chega DEPOIS do pivo, entao a asserticao espera a promessa assentar.
    await tripEnded();
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  /**
   * O backend resolve o tenant pelo claim do TOKEN, não pelo `selectedCompanyId` do
   * armazenamento. Gravar a escolha e navegar sem pedir `/auth/select-company/{id}`
   * deixava a barra lateral anunciando a empresa B enquanto TODA chamada seguinte
   * respondia dados da empresa A.
   */
  it('pede o token da nova empresa e só navega depois de persistir', async () => {
    let tokenAoNavegar: string | undefined;
    navigate.mockImplementation(() => {
      tokenAoNavegar = store['token'];
    });

    layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' });

    expect(httpPost).toHaveBeenCalledWith(
      `${environment.apiUrl}/auth/select-company/company-b`,
      {},
    );
    expect(store['token']).toBe('jwt-da-company-b');
    // O destino agora vem DEPOIS do pivo, entao `navigate` roda num microtask.
    await tripEnded();
    expect(tokenAoNavegar).toBe('jwt-da-company-b');
  });

  it('troca recusada não muda o estado local, não navega e avisa quem clicou', () => {
    httpPost.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    const toasts = TestBed.inject(NotificationService);
    layout.toggleTenant();

    layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' });

    expect(store['token']).toBe('jwt');
    expect(store['selectedCompanyId']).toBe('company-a');
    expect(store['selectedCompanyName']).toBeUndefined();
    expect(store['selectedRole']).toBeUndefined();
    expect(layout.selectedTenant().id).toBe('company-a');
    expect(navigate).not.toHaveBeenCalled();
    // O seletor continua aberto: a troca não aconteceu, então tentar de novo é um clique.
    expect(layout.isTenantOpen()).toBe(true);
    expect(layout.switchingTenantId()).toBeNull();
    expect(toasts.notifications().some((n) => n.kind === 'error')).toBe(true);
  });

  it.each([
    ['trocar de empresa', () => layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' })],
    ['abrir um cadastro', () => layout.resumeOnboarding({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' } as never)],
  ])('quem sai do app no meio de %s não leva aviso para o login', (_, start) => {
    let fail: (error: unknown) => void = () => undefined;
    httpPost.mockReturnValue(
      new Observable((subscriber) => {
        fail = (error) => subscriber.error(error);
      }),
    );
    const session = TestBed.inject(SessionService) as unknown as { clears: number };
    session.clears = 0;
    start();
    session.clears = 1;
    TestBed.inject(SessionResetRegistry).run();
    // Já solto antes de a resposta chegar: ela pode nunca chegar.
    expect(layout.switchingTenantId()).toBeNull();

    // A sessão nova começa a própria troca; o erro atrasado da antiga não a solta nem avisa.
    const failOld = fail;
    start();
    expect(httpPost).toHaveBeenCalledTimes(2);
    failOld(new HttpErrorResponse({ status: 401 }));
    expect(TestBed.inject(NotificationService).notifications()).toEqual([]);
    expect(layout.switchingTenantId()).toBe('company-b');
  });

  it('um segundo clique enquanto a troca está em voo não dispara outra chamada', async () => {
    let emit: ((value: { token: string }) => void) | null = null;
    httpPost.mockReturnValue(
      new Observable<{ token: string }>((subscriber) => {
        emit = (value) => {
          subscriber.next(value);
          subscriber.complete();
        };
      }),
    );

    const beta = { id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' };
    layout.selectTenant(beta);
    layout.selectTenant(beta);

    expect(httpPost).toHaveBeenCalledTimes(1);
    expect(layout.switchingTenantId()).toBe('company-b');

    emit!({ token: 'jwt-da-company-b' });

    // The lock holds until home opens: a second switch cannot start on top of this one.
    expect(layout.switchingTenantId()).toBe('company-b');
    await tripEnded();
    expect(layout.switchingTenantId()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('reselecionar a mesma empresa não descarta o cache', () => {
    feed.startPolling();
    feed.list().subscribe();
    const ticksBefore = unreadCountCalls();

    layout.selectTenant({ id: 'company-a', name: 'Alpha', role: 'OWNER', initial: 'A' });

    expect(unreadCountCalls()).toBe(ticksBefore);
    expect(feed.items()).toHaveLength(1);
  });

  describe('ordem da lista de empresas: as de dono primeiro', () => {
    function membership(companyId: string, role: 'OWNER' | 'MANAGER' | 'DRIVER', status: 'ACTIVE' | 'ONBOARDING' = 'ACTIVE') {
      return {
        companyId,
        companyName: companyId,
        role,
        roleLabel: '',
        status,
        lastSelectedAt: null,
        needsOnboarding: status === 'ONBOARDING',
      };
    }

    it('vínculos de /auth/memberships: OWNER > MANAGER > DRIVER, ordem do backend dentro do papel', () => {
      TestBed.inject(MembershipsService).seedFromMe({
        memberships: [
          membership('d-1', 'DRIVER'),
          membership('m-1', 'MANAGER', 'ONBOARDING'),
          membership('o-1', 'OWNER'),
          membership('d-2', 'DRIVER'),
          membership('o-2', 'OWNER'),
        ],
        pendingInvites: [],
        defaultCompanyId: 'd-1',
      });

      expect(layout.switcherEntries().map((e) => e.id)).toEqual(['o-1', 'o-2', 'm-1', 'd-1', 'd-2']);
    });

    it('snapshot de userCompanies (sem /auth/memberships): mesma ordem', () => {
      store['userCompanies'] = JSON.stringify([
        { companyId: 'd-1', companyName: 'D', role: 'DRIVER' },
        { companyId: 'm-1', companyName: 'M', role: 'MANAGER' },
        { companyId: 'o-1', companyName: 'O', role: 'OWNER' },
      ]);
      layout.refreshTenants();

      expect(layout.switcherEntries().map((e) => e.id)).toEqual(['o-1', 'm-1', 'd-1']);
    });

    it('sem seleção (ou seleção vencida): a empresa mostrada segue OWNER > MANAGER > DRIVER, não a 1ª linha', () => {
      store['userCompanies'] = JSON.stringify([
        { companyId: 'd-1', companyName: 'D', role: 'DRIVER' },
        { companyId: 'm-1', companyName: 'M', role: 'MANAGER' },
        { companyId: 'o-1', companyName: 'O', role: 'OWNER' },
      ]);
      store['selectedCompanyId'] = 'empresa-que-nao-esta-mais-na-lista';
      layout.refreshTenants();

      expect(layout.selectedTenant().id).toBe('o-1');
    });
  });

  /**
   * FIX-0363 — a lista do seletor era um SNAPSHOT do login: uma empresa em que
   * o usuario entrou DEPOIS (aceitar um convite) so aparecia depois de deslogar
   * e logar. Com convites em producao, esse virou o caminho normal.
   */
  describe('lista de empresas vinda de /auth/me na troca (FIX-0363)', () => {
    /** Empresa que chegou por convite DEPOIS do login desta sessao. */
    const comConvite = [
      ...companies,
      { companyId: 'company-c', companyName: 'Gama', role: 'DRIVER' },
    ];

    function serveMeWith(list: unknown[]): void {
      httpGet.mockImplementation((url: string) => {
        const u = String(url);
        if (u.endsWith('/auth/me')) return of({ companies: list });
        if (u.endsWith('/unread-count')) return of({ count: unreadCountResponse });
        return of({ content: [], page: 0, size: 10, total: 1 });
      });
    }

    it('mostra a empresa nova depois de trocar, sem relogar', () => {
      serveMeWith(comConvite);
      expect(layout.tenants().map((t) => t.id)).toEqual(['company-a', 'company-b']);

      layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' });

      expect(httpGet.mock.calls.some((c) => String(c[0]).endsWith('/auth/me'))).toBe(true);
      expect(layout.tenants().map((t) => t.id)).toEqual([
        'company-a',
        'company-b',
        'company-c',
      ]);
    });

    /** O papel tambem vem da fonte: um papel que mudou no servidor chega junto. */
    it('adota o papel que /auth/me devolve para a empresa selecionada', () => {
      serveMeWith([
        { companyId: 'company-a', companyName: 'Alpha', role: 'OWNER' },
        { companyId: 'company-b', companyName: 'Beta', role: 'OWNER' },
      ]);

      layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' });

      expect(layout.selectedTenant().role).toBe('OWNER');
    });

    /**
     * A troca JA deu certo e o token novo ja esta gravado: uma falha ao reler a
     * lista nao pode desfazer nada nem alarmar quem trocou com sucesso.
     */
    it('ignora em silencio uma falha do /auth/me, sem desfazer a troca', async () => {
      httpGet.mockImplementation((url: string) => {
        const u = String(url);
        if (u.endsWith('/auth/me')) {
          return throwError(() => new HttpErrorResponse({ status: 500 }));
        }
        if (u.endsWith('/unread-count')) return of({ count: unreadCountResponse });
        return of({ content: [], page: 0, size: 10, total: 1 });
      });

      layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' });

      expect(store['selectedCompanyId']).toBe('company-b');
      await tripEnded();
      expect(navigate).toHaveBeenCalledWith(['/dashboard']);
      expect(layout.tenants().map((t) => t.id)).toEqual(['company-a', 'company-b']);
    });
  });
});

/**
 * O store é singleton de raiz e lê `userCompanies` UMA vez, na construção.
 * Como o shell do admin já está montado quando a impersonação começa, sem uma
 * releitura explícita a barra lateral seguiria oferecendo as empresas dele — e
 * um clique gravaria id/nome/papel de OUTRA empresa por cima da sessão ativa,
 * deixando o banner afirmando uma empresa e o resto da interface outra.
 */
describe('LayoutStore durante uma sessão de impersonação', () => {
  const adminCompanies = [
    { companyId: 'admin-co', companyName: 'Empresa do admin', role: 'OWNER' },
    { companyId: 'admin-co-2', companyName: 'Outra do admin', role: 'MANAGER' },
  ];

  let store: Record<string, string>;
  let navigate: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let httpPost: ReturnType<typeof vi.fn>;
  let layout: LayoutStore;

  beforeEach(() => {
    TestBed.resetTestingModule();
    store = {
      token: 'jwt',
      userCompanies: JSON.stringify(adminCompanies),
      selectedCompanyId: 'admin-co',
    };
    navigate = vi.fn(opened);
    // A troca passa pelo pivo ANTES do destino; sem este dobro o `.then` estoura.
    navigateByUrl = vi.fn(() => Promise.resolve(true));
    httpPost = vi.fn(() => of({ token: 'jwt-da-admin-co-2' }));

    TestBed.configureTestingModule({
      providers: [
        LayoutStore,
        NotificationFeedService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: Router, useValue: { navigate, navigateByUrl, events: routerEvents } },
        {
          provide: HttpClient,
          useValue: { get: vi.fn(() => of({ count: 0 })), post: httpPost, patch: vi.fn() },
        },
        {
          provide: SessionService,
          useValue: {
            getItem: (key: string) => store[key] ?? null,
            setItem: (key: string, value: string) => {
              store[key] = value;
            },
            setToken: (token: string) => {
              store['token'] = token;
            },
            getToken: () => store['token'] ?? null,
            getCompanyRoleFromToken: () => null,
            getCompanyIdFromToken: () => null,
          },
        },
      ],
    });

    layout = TestBed.inject(LayoutStore);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('refreshTenants() troca a lista pelas empresas observadas', () => {
    expect(layout.tenants()).toHaveLength(2);

    // É o que `ImpersonationService.begin()` grava.
    store['userCompanies'] = JSON.stringify([
      { companyId: 'co-1', companyName: 'Locadora Alfa', role: 'OWNER' },
    ]);
    store['selectedCompanyId'] = 'co-1';
    store[IMPERSONATION_STATE_KEY] = JSON.stringify({ sessionId: 's1', companyId: 'co-1' });

    layout.refreshTenants();

    expect(layout.tenants()).toHaveLength(1);
    expect(layout.tenants()[0].id).toBe('co-1');
    expect(layout.selectedTenant().id).toBe('co-1');
  });

  it('um clique numa empresa do admin NÃO sobrescreve a sessão de impersonação', () => {
    store[IMPERSONATION_STATE_KEY] = JSON.stringify({ sessionId: 's1', companyId: 'co-1' });
    store['selectedCompanyId'] = 'co-1';
    store['selectedCompanyName'] = 'Locadora Alfa';
    store['selectedRole'] = 'OWNER';
    layout.toggleTenant();

    layout.selectTenant({ id: 'admin-co-2', name: 'Outra do admin', role: 'MANAGER', initial: 'O' });

    expect(store['selectedCompanyId']).toBe('co-1');
    expect(store['selectedCompanyName']).toBe('Locadora Alfa');
    expect(store['selectedRole']).toBe('OWNER');
    expect(navigate).not.toHaveBeenCalled();
    // Nem chega no servidor: o `impersonationInterceptor` barra `/auth/select-company`
    // de propósito, e a saída antecipada evita até a tentativa.
    expect(httpPost).not.toHaveBeenCalled();
    // Ainda assim o seletor fecha — nada de dropdown preso aberto.
    expect(layout.isTenantOpen()).toBe(false);
  });

  it('sem sessão de impersonação a troca de empresa continua normal', async () => {
    layout.selectTenant({ id: 'admin-co-2', name: 'Outra do admin', role: 'MANAGER', initial: 'O' });

    expect(store['selectedCompanyId']).toBe('admin-co-2');
    expect(store['token']).toBe('jwt-da-admin-co-2');
    await tripEnded();
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  // ================== TROCAR ESTANDO NO DESTINO (P0 de producao) ==================
  /**
   * O DEFEITO, reproduzido em producao: trocar de empresa pelo seletor nao trocava os dados.
   * O seletor passava a dizer a empresa nova e o painel continuava com os numeros da
   * anterior.
   *
   * A CAUSA: a troca terminava em `navigate(['/dashboard'])`. Estando a pessoa JA no
   * dashboard — a tela inicial, logo o caso comum — isso e um NO-OP: o Angular reaproveita o
   * componente, `ngOnInit` nao roda de novo e nada recarrega. Trocar estando em OUTRA tela
   * funcionava, o que fazia o defeito parecer intermitente.
   *
   * O conserto passa por uma rota-pivo inerte antes do destino, o que forca a recriacao da
   * arvore. Este caso afirma a SEQUENCIA, que e o mecanismo: sem o pivo, o destino sozinho
   * nao recria nada.
   */
  it('a troca passa pelo PIVO antes do destino, para recriar as telas', async () => {
    layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' });
    await tripEnded();

    expect(navigateByUrl).toHaveBeenCalledWith('/trocando-empresa', {
      skipLocationChange: true,
    });
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  /**
   * A ORDEM importa e por isso tem caso proprio: destino antes do pivo recriaria a tela e
   * depois a jogaria fora, voltando ao no-op. E `skipLocationChange` mantem a URL — sem
   * ele, a barra de endereco mostraria a rota-pivo por um instante.
   */
  it('o pivo vem ANTES do destino, e sem mudar a URL', async () => {
    const ordem: string[] = [];
    navigateByUrl.mockImplementation((url: string) => {
      ordem.push('pivo:' + url);
      return Promise.resolve(true);
    });
    navigate.mockImplementation((commands: unknown[]) => {
      ordem.push('destino:' + String(commands[0]));
      return Promise.resolve(true);
    });

    layout.selectTenant({ id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' });
    await tripEnded();

    expect(ordem).toEqual(['pivo:/trocando-empresa', 'destino:/dashboard']);
  });

  /**
   * QA in production (24/12, A1): until the pivot opens, the guards ask the server about the new
   * company, and the page of the previous one stayed on screen with its cards.
   */
  describe('the page of the previous company', () => {
    const beta: Tenant = { id: 'company-b', name: 'Beta', role: 'MANAGER', initial: 'B' };
    let pivot: { resolve: (ok: boolean) => void; reject: (reason: unknown) => void };
    let home: (ok: boolean) => void;
    const settle = () => new Promise((resolve) => setTimeout(resolve));

    beforeEach(() => {
      navigateByUrl.mockImplementation(
        () => new Promise<boolean>((resolve, reject) => (pivot = { resolve, reject })),
      );
      navigate.mockImplementation(
        () =>
          new Promise<boolean>((resolve) => {
            home = (ok) => {
              if (ok) opened();
              resolve(ok);
            };
          }),
      );
    });
    afterEach(() => vi.useRealTimers());

    it.each([
      ['the pivot opens', () => pivot.resolve(true)],
      ['another navigation cancels the pivot', () => pivot.resolve(false)],
      ['a guard of the pivot fails', () => pivot.reject(new Error('guard'))],
    ])('%s: no page and no other switch until home opens, and then a new page', async (_, end) => {
      const [before] = layout.pageKeys();
      layout.selectTenant(beta);
      expect(layout.pageKeys()).toEqual([]);
      expect(layout.switchingTenantId()).toBe('company-b');

      end();
      await settle();
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/dashboard']);
      expect(layout.pageKeys()).toEqual([]);

      home(true);
      await settle();
      expect(layout.pageKeys()).toHaveLength(1);
      expect(layout.pageKeys()[0]).not.toBe(before);
      expect(layout.switchingTenantId()).toBeNull();
    });

    /** The full page load, which jsdom cannot do. */
    const loadAgain = () =>
      vi
        .spyOn(layout as unknown as { loadAgain(path: string): void }, 'loadAgain')
        .mockReturnValue(undefined);

    it('a guard that never answers: the app loads again at home, once, and never the old page', async () => {
      vi.useFakeTimers();
      const load = loadAgain();
      layout.selectTenant(beta);
      await vi.advanceTimersByTimeAsync(14_000);
      expect(load).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(load).toHaveBeenCalledExactlyOnceWith('/dashboard');
      expect(layout.pageKeys()).toEqual([]);
    });

    it('home was cancelled or refused and no page opened: the limit still holds', async () => {
      vi.useFakeTimers();
      const load = loadAgain();
      layout.selectTenant(beta);
      pivot.resolve(true);
      await vi.advanceTimersByTimeAsync(0);
      home(false);
      await vi.advanceTimersByTimeAsync(14_000);
      expect(layout.pageKeys()).toEqual([]);
      expect(layout.switchingTenantId()).toBe('company-b');
      await vi.advanceTimersByTimeAsync(2_000);
      expect(load).toHaveBeenCalledExactlyOnceWith('/dashboard');
    });

    it('home fails to open: the app loads again at home instead of an empty screen', async () => {
      const load = loadAgain();
      navigate.mockImplementation(() => Promise.reject(new Error('chunk')));
      layout.selectTenant(beta);
      pivot.resolve(true);
      await settle();
      expect(load).toHaveBeenCalledExactlyOnceWith('/dashboard');
      expect(layout.pageKeys()).toEqual([]);
    });

    it.each(['home opened', 'the person signed out'])('%s: no page load later', async (how) => {
      vi.useFakeTimers();
      const load = loadAgain();
      layout.selectTenant(beta);
      if (how === 'home opened') {
        pivot.resolve(true);
        await vi.advanceTimersByTimeAsync(0);
        home(true);
      } else TestBed.inject(SessionResetRegistry).run();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(load).not.toHaveBeenCalled();
      expect(layout.pageKeys()).toHaveLength(1);
    });

    it('a second switch cannot start while the first one is leaving', () => {
      layout.selectTenant(beta);
      httpPost.mockClear();
      layout.selectTenant({ id: 'company-c', name: 'Gama', role: 'OWNER', initial: 'G' });
      expect(httpPost).not.toHaveBeenCalled();
      expect(store['selectedCompanyId']).toBe('company-b');
    });

    it('signing out in the middle: no navigation home, and nothing stays empty or locked', async () => {
      layout.selectTenant(beta);
      TestBed.inject(SessionResetRegistry).run();
      expect(layout.pageKeys()).toHaveLength(1);
      pivot.resolve(false);
      await settle();
      expect(navigate).not.toHaveBeenCalled();
      expect(layout.switchingTenantId()).toBeNull();
    });
  });

  /**
   * CONTRAPESO: reselecionar a MESMA empresa nao e troca e nao pode custar uma recriacao de
   * tudo. O `commitTenant` ja protegia o descarte de cache com essa condicao; o pivo nao
   * pode escapar dela.
   */
  it('reselecionar a mesma empresa nao passa pelo pivo', async () => {
    // Neste describe a empresa corrente e `admin-co` (ver o `store` do beforeEach).
    layout.selectTenant({ id: 'admin-co', name: 'Admin Co', role: 'OWNER', initial: 'A' });
    await tripEnded();

    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(layout.pageKeys()).toHaveLength(1);
  });
});

/**
 * Quem decide se o shell é o do motorista: o papel do TOKEN (a fonte do menu e do
 * `roleGuard`), nunca o espelho do tenant — e a barra de topo só abaixo de lg.
 */
describe('LayoutStore — shell do motorista', () => {
  function storeFor(tokenRole: string | null, mirroredRole = 'OWNER'): LayoutStore {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SessionService,
          useValue: {
            getItem: (key: string) =>
              key === 'userCompanies'
                ? JSON.stringify([{ companyId: 'c', companyName: 'X', role: mirroredRole }])
                : key === 'selectedCompanyId'
                  ? 'c'
                  : null,
            setItem: () => void 0,
            removeItem: () => void 0,
            isPlatformAdmin: () => false,
            getCompanyRoleFromToken: () => tokenRole,
          },
        },
      ],
    });
    return TestBed.inject(LayoutStore);
  }

  it('DRIVER no token: shell do motorista; barra só no celular', () => {
    const layout = storeFor('DRIVER');
    expect(layout.isDriverShell()).toBe(true);
    layout.setMobile(false);
    expect(layout.mobileTopBar()).toBe(false);
    layout.setMobile(true);
    expect(layout.mobileTopBar()).toBe(true);
  });

  it('OWNER, MANAGER ou sem papel: a barra de topo também existe no celular, e só nele', () => {
    for (const role of ['OWNER', 'MANAGER', null]) {
      const layout = storeFor(role);
      layout.setMobile(true);
      expect(layout.isDriverShell()).toBe(false);
      expect(layout.mobileTopBar()).toBe(true);
      layout.setMobile(false);
      expect(layout.mobileTopBar()).toBe(false);
    }
  });

  it('o espelho do tenant dizendo DRIVER não decide: vale o token', () => {
    const layout = storeFor('OWNER', 'DRIVER');
    layout.setMobile(true);
    expect(layout.selectedTenant().role).toBe('DRIVER');
    expect(layout.isDriverShell()).toBe(false);
  });
});
