import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { HttpClient, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { convertToParamMap } from '@angular/router';
import { EMPTY, EmptyError, Observable, of, throwError } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { OauthSuccess } from './oauth-success';
import { AuthService } from '../../services/auth.service';
import { SessionService } from '../../services/session.service';
import { AUTH_METHOD_KEY } from '../../services/conversion-events.service';
import { CompanySelectionService } from '../../services/company-selection.service';
import { Membership } from '../../types/membership.type';
import { MeResponse } from '../../types/me-response.type';

describe('OauthSuccess', () => {
  let component: OauthSuccess;
  let fixture: ComponentFixture<OauthSuccess>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OauthSuccess],
      providers: [
        provideRouter([
          { path: 'login', children: [] },
          { path: 'dashboard', children: [] },
          { path: 'onboarding', children: [] },
        ]),
        provideHttpClient(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OauthSuccess);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders the shared full-page loader with its own wording', () => {
    fixture.detectChanges();
    const loader = (fixture.nativeElement as HTMLElement).querySelector('app-page-loader');
    expect(loader?.querySelector('h1')?.textContent).toContain('Processando autenticação');
    expect(loader?.querySelector('p')?.textContent).toContain('Aguarde enquanto finalizamos o login.');
    expect(loader?.querySelector('.animate-spin')).not.toBeNull();
  });
});

describe('OauthSuccess routing (systemRole aware)', () => {
  function buildMe(overrides: Partial<MeResponse>): MeResponse {
    return {
      id: 'u-1',
      name: 'X',
      email: 'x@x.com',
      document: null,
      companies: [],
      onboardingCompleted: false,
      systemRole: 'USER',
      ...overrides,
    };
  }

  async function setup(
    me: MeResponse,
    stored: Record<string, string> = {},
    companyRole: string | null = null,
    selectDetailed = vi.fn((_companyId: string): Observable<unknown> => EMPTY),
  ) {
    const navigate = vi.fn();
    const navigateByUrl = vi.fn();
    const authService = {
      getMe: vi.fn().mockReturnValue(of(me)),
      hydrateSession: vi.fn(() => of(me)),
    };
    const store = { ...stored };
    const sessionService = {
      clear: vi.fn(() => {
        for (const key of Object.keys(store)) delete store[key];
      }),
      setToken: vi.fn(),
      getItem: vi.fn((key: string) => store[key] ?? null),
      setItem: vi.fn((key: string, value: string) => {
        store[key] = value;
      }),
      // O papel da empresa vem do TOKEN; o teste decide qual token a sessao tem.
      getCompanyRoleFromToken: vi.fn(() => companyRole),
      // O `/auth/me` grava o id do usuário; aqui, o do `me`.
      getUserId: vi.fn(() => store['id'] ?? me.id),
      // Mesmo contrato do `SessionService`: guarda rascunhos e o "voltar para" e os recoloca.
      preserveAcrossRelogin: vi.fn(() => {
        const kept = Object.entries(store).filter(
          ([key]) => key.startsWith('rentalCreateDraft:') || key === 'returnAfterLogin',
        );
        return () => kept.forEach(([key, value]) => (store[key] = value));
      }),
      takeReturnUrl: vi.fn((userId: string | null) => {
        const raw = store['returnAfterLogin'];
        delete store['returnAfterLogin'];
        if (!raw) return null;
        const saved = JSON.parse(raw) as { userId: string; url: string };
        return saved.userId === userId ? saved.url : null;
      }),
    };

    await TestBed.configureTestingModule({
      imports: [OauthSuccess],
      providers: [
        // The only entry is the `?code=` exchange; it answers with the session JWT.
        { provide: HttpClient, useValue: { post: vi.fn(() => of({ token: 'exchanged-jwt' })) } },
        { provide: Router, useValue: { navigate, navigateByUrl } },
        { provide: AuthService, useValue: authService },
        { provide: SessionService, useValue: sessionService },
        { provide: CompanySelectionService, useValue: { selectDetailed } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({ code: 'one-time-code' }) },
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(OauthSuccess);
    fixture.detectChanges();
    await fixture.whenStable();
    return { navigate, navigateByUrl, authService, sessionService, store };
  }

  /**
   * Convite: o login existe só para aceitar o convite, então `/auth/me` é pulado — o
   * convidado ainda não tem empresa e cairia em /onboarding. O token bruto é reposto
   * DEPOIS do `clear()`, que derruba o sessionStorage inteiro.
   */
  it('volta para a página do convite quando há token de convite pendente', async () => {
    const { navigate, authService, sessionService } = await setup(
      buildMe({ systemRole: 'USER', companies: [] }),
      { pendingInviteToken: 'raw-token' },
    );

    expect(authService.getMe).not.toHaveBeenCalled();
    expect(sessionService.setItem).toHaveBeenCalledWith('pendingInviteToken', 'raw-token');
    expect(navigate).toHaveBeenCalledWith(['/convite'], {
      replaceUrl: true,
      state: { inviteResume: true },
    });
  });

  /** O `sign_up` do GA4 lê o `method` daqui; gravado DEPOIS do `clear()`, ou o wipe o apagaria. */
  it('a escolha de plano das páginas antigas não atravessa o login', async () => {
    const { store } = await setup(buildMe({ systemRole: 'USER', companies: [] }), {
      planIntent: 'PRO',
    });
    expect(store['planIntent']).toBeUndefined();
  });

  it('grava o meio do login (google) na sessão, depois do wipe', async () => {
    const { sessionService, store } = await setup(buildMe({ systemRole: 'USER', companies: [] }));

    expect(sessionService.setItem).toHaveBeenCalledWith(AUTH_METHOD_KEY, 'google');
    expect(store[AUTH_METHOD_KEY]).toBe('google');
  });

  it('routes PLATFORM_ADMIN with companies=[] straight to /dashboard', async () => {
    const { navigate } = await setup(
      buildMe({ systemRole: 'PLATFORM_ADMIN', companies: [] }),
    );
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('routes USER with companies=[] to /onboarding (unchanged behavior)', async () => {
    const { navigate } = await setup(buildMe({ systemRole: 'USER', companies: [] }));
    expect(navigate).toHaveBeenCalledWith(['/onboarding']);
  });

  it('quem veio do cadastro do motorista chega ao onboarding já com a escolha', async () => {
    const stored = { 'mch:signup-profile': 'motorista' };
    const { navigate, store } = await setup(buildMe({ companies: [] }), stored);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/onboarding'], {
      queryParams: { perfil: 'motorista' },
    });
    expect(store['mch:signup-profile']).toBeUndefined();
  });

  it('quem já tem conta entra na casa dela, mesmo vindo do cadastro do motorista', async () => {
    const me = buildMe({ hasCompletedOnboarding: true });
    const { navigate } = await setup(me, { 'mch:signup-profile': 'motorista' });
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/dashboard']);
  });

  it('routes USER with companies to /dashboard', async () => {
    const { navigate } = await setup(
      buildMe({
        systemRole: 'USER',
        companies: [{ companyId: 'c-1', companyName: 'A', role: 'OWNER' }],
      }),
    );
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('sends a DRIVER to his own panel, not to a /dashboard that would bounce him with a notice', async () => {
    const { navigate } = await setup(
      buildMe({
        systemRole: 'USER',
        companies: [{ companyId: 'c-1', companyName: 'A', role: 'DRIVER' }],
        hasCompletedOnboarding: true,
      }),
      {},
      'DRIVER',
    );
    expect(navigate).toHaveBeenCalledWith(['/meu-painel']);
  });

  it('routes to /dashboard when hasCompletedOnboarding=true even if companies=[]', async () => {
    const { navigate } = await setup(
      buildMe({
        systemRole: 'USER',
        companies: [],
        hasCompletedOnboarding: true,
      }),
    );
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('routes to /onboarding when hasCompletedOnboarding=false even if companies has entries', async () => {
    const { navigate } = await setup(
      buildMe({
        systemRole: 'USER',
        companies: [{ companyId: 'c-1', companyName: 'A', role: 'OWNER' }],
        hasCompletedOnboarding: false,
      }),
    );
    expect(navigate).toHaveBeenCalledWith(['/onboarding']);
  });

  it('falls back to companies-length derivation when hasCompletedOnboarding is missing (deploy skew)', async () => {
    const { navigate } = await setup(
      buildMe({
        systemRole: 'USER',
        companies: [{ companyId: 'c-1', companyName: 'A', role: 'OWNER' }],
      }),
    );
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  /** FIX-1096: quem aceitou o convite e parou no meio volta para o cadastro DO CONVITE. */
  describe('convite aceito, cadastro por terminar', () => {
    const membership = (role: Membership['role'], more: Partial<Membership> = {}): Membership => ({
      companyId: `c-${role}`,
      companyName: 'Locadora Exemplo',
      role,
      roleLabel: role,
      status: 'ONBOARDING',
      lastSelectedAt: null,
      needsOnboarding: true,
      ...more,
    });
    const invited = (...memberships: Membership[]) =>
      buildMe({ memberships, hasCompletedOnboarding: false, needsOwnerOnboarding: false });
    const toRegistration = () =>
      vi.fn((_companyId: string): Observable<unknown> =>
        of({ kind: 'INVITE_ONBOARDING', token: 'invite', next: 'MANAGER_ONBOARDING' }),
      );

    it.each<Membership['role']>(['STAFF', 'MANAGER', 'DRIVER'])(
      '%s sem empresa ativa: cai no cadastro do convite, não no de criar empresa',
      async (role) => {
        const select = toRegistration();
        const { navigate } = await setup(invited(membership(role)), {}, null, select);
        expect(select).toHaveBeenCalledExactlyOnceWith(`c-${role}`, expect.anything());
        expect(navigate).toHaveBeenCalledExactlyOnceWith(['/convite/cadastro'], { replaceUrl: true });
      },
    );

    it('com uma empresa ativa, o convite pendente não muda o caminho de hoje', async () => {
      const select = toRegistration();
      const me = {
        ...invited(membership('STAFF')),
        companies: [{ companyId: 'c-1', companyName: 'A', role: 'OWNER' as const }],
        hasCompletedOnboarding: true,
      };
      const { navigate } = await setup(me, {}, 'OWNER', select);
      expect(select).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/dashboard']);
    });

    it('sem vínculo nenhum: continua criando a empresa', async () => {
      const select = toRegistration();
      const { navigate } = await setup(invited(), {}, null, select);
      expect(select).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/onboarding']);
    });

    it('dois convites: abre o do papel mais alto; no mesmo papel, o mais antigo', async () => {
      const byRole = toRegistration();
      await setup(invited(membership('DRIVER'), membership('MANAGER')), {}, null, byRole);
      expect(byRole).toHaveBeenCalledExactlyOnceWith('c-MANAGER', expect.anything());

      TestBed.resetTestingModule();
      const byAge = toRegistration();
      const older = membership('STAFF', { companyId: 'c-old' });
      const newer = membership('STAFF', { companyId: 'c-new' });
      await setup(invited(older, newer), {}, null, byAge);
      expect(byAge).toHaveBeenCalledExactlyOnceWith('c-old', expect.anything());
    });

    it('o cadastro acabou em outra aba: a resposta é a sessão da empresa, e a pessoa entra', async () => {
      const select = vi.fn(() => of({ kind: 'ACCESS', token: 'session' }));
      const { navigate, authService } = await setup(invited(membership('DRIVER')), {}, 'DRIVER', select);
      // A lista de empresas desta aba ainda era a de antes, vazia: é lida de novo com o token da empresa.
      expect(authService.hydrateSession).toHaveBeenCalledOnce();
      expect(authService.hydrateSession.mock.invocationCallOrder[0]).toBeLessThan(
        navigate.mock.invocationCallOrder[0],
      );
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/meu-painel']);
    });

    it.each([
      [new HttpErrorResponse({ status: 403 }), 'convite'],
      [new HttpErrorResponse({ status: 503 }), 'dados'],
      [new Error('sem token'), 'dados'],
    ])('o servidor não abriu o convite: volta ao login com o motivo, nunca ao de criar empresa', async (error, erro) => {
      const select = vi.fn(() => throwError(() => error));
      const { navigate } = await setup(invited(membership('STAFF')), {}, null, select);
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/login'], {
        queryParams: { erro },
        replaceUrl: true,
      });
    });
  });

  it('sessão que caiu: o rascunho atravessa o login de novo e o MESMO usuário volta à tela', async () => {
    const draft = JSON.stringify({ v: 1, form: { driverId: 'drv-2' } });
    const { navigate, navigateByUrl, store } = await setup(
      buildMe({ id: 'u-1', systemRole: 'USER', companies: [{ companyId: 'c-1', companyName: 'A', role: 'OWNER' }] }),
      {
        'rentalCreateDraft:u-1:c-1': draft,
        returnAfterLogin: JSON.stringify({ userId: 'u-1', url: '/alugueis/novo' }),
        token: 'old',
      },
    );
    expect(store['rentalCreateDraft:u-1:c-1']).toBe(draft);
    expect(store['token']).toBeUndefined();
    expect(navigateByUrl).toHaveBeenCalledWith('/alugueis/novo');
    expect(navigate).not.toHaveBeenCalled();
    expect(store['returnAfterLogin']).toBeUndefined();
  });

  it('PLATFORM_ADMIN com a sessão caída também volta à tela (antes caía no /dashboard)', async () => {
    const { navigate, navigateByUrl, store } = await setup(
      buildMe({ id: 'u-1', systemRole: 'PLATFORM_ADMIN', companies: [{ companyId: 'c-1', companyName: 'A', role: 'OWNER' }] }),
      { returnAfterLogin: JSON.stringify({ userId: 'u-1', url: '/alugueis/novo' }) },
    );
    expect(navigateByUrl).toHaveBeenCalledWith('/alugueis/novo');
    expect(navigate).not.toHaveBeenCalled();
    expect(store['returnAfterLogin']).toBeUndefined();
  });

  it('outro usuário entrando: não volta à tela do anterior', async () => {
    const { navigate, navigateByUrl } = await setup(
      buildMe({ id: 'u-2', systemRole: 'USER', companies: [{ companyId: 'c-1', companyName: 'A', role: 'OWNER' }] }),
      { returnAfterLogin: JSON.stringify({ userId: 'u-1', url: '/alugueis/novo' }) },
    );
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });
});

/**
 * Security audit 2026-11-29, M1 (login CSRF): the callback used to accept a raw JWT as
 * `?token=`, so anyone could send a victim `/oauth-success?token=<attacker's JWT>` and sign
 * them into the attacker's account. The back end only ever redirects with `?code=`, so the
 * page must ignore `?token=` completely: no session write, no `/auth/me`, back to `/login`.
 */
describe('OauthSuccess — a raw ?token= in the URL is ignored', () => {
  it('does not store the token and sends the user to /login', async () => {
    const navigate = vi.fn();
    const post = vi.fn();
    const getMe = vi.fn();
    const sessionService = {
      clear: vi.fn(),
      setToken: vi.fn(),
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      getUserId: vi.fn(() => null),
      takeReturnUrl: vi.fn(() => null),
      preserveAcrossRelogin: vi.fn(() => () => undefined),
    };

    await TestBed.configureTestingModule({
      imports: [OauthSuccess],
      providers: [
        { provide: HttpClient, useValue: { post } },
        { provide: Router, useValue: { navigate, navigateByUrl: vi.fn() } },
        { provide: AuthService, useValue: { getMe } },
        { provide: SessionService, useValue: sessionService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({ token: 'attacker-jwt' }) },
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(OauthSuccess);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(sessionService.setToken).not.toHaveBeenCalled();
    expect(getMe).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });
});

/**
 * Falha na troca do código: antes voltava ao /login em silêncio e a pessoa não sabia se
 * tinha falhado ou se a página só recarregou. Agora volta com `?erro=google`, que o login lê.
 */
describe('OauthSuccess — falha na troca volta ao login com o motivo', () => {
  async function run(
    post: ReturnType<typeof vi.fn>,
    getMe = vi.fn(),
    profile: string | null = null,
  ): Promise<{
    navigate: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  }> {
    const navigate = vi.fn();
    const clear = vi.fn();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OauthSuccess],
      providers: [
        { provide: HttpClient, useValue: { post } },
        { provide: Router, useValue: { navigate, navigateByUrl: vi.fn() } },
        { provide: AuthService, useValue: { getMe } },
        {
          provide: SessionService,
          useValue: {
            clear,
            setToken: vi.fn(),
            getItem: vi.fn((key: string) => (key === 'mch:signup-profile' ? profile : null)),
            setItem: vi.fn(),
            getUserId: vi.fn(() => null),
            takeReturnUrl: vi.fn(() => null),
            preserveAcrossRelogin: vi.fn(() => () => undefined),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ code: 'abc' }) } },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(OauthSuccess);
    fixture.detectChanges();
    await fixture.whenStable();
    return { navigate, clear };
  }

  it('erro do servidor → limpa a sessão e volta com ?erro=google', async () => {
    const { navigate, clear } = await run(vi.fn(() => throwError(() => new Error('boom'))));
    expect(clear).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { erro: 'google' },
      replaceUrl: true,
    });
  });

  it('quem saiu do cadastro do motorista volta para ele, com o motivo', async () => {
    const failed = vi.fn(() => throwError(() => new Error('boom')));
    const { navigate } = await run(failed, vi.fn(), 'motorista');
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { modo: 'cadastro', perfil: 'motorista', erro: 'google' },
      replaceUrl: true,
    });
  });

  it('a sessão mudou no caminho → volta ao login sem limpar a sessão nova', async () => {
    const { navigate, clear } = await run(
      vi.fn(() => of({ token: 'jwt' })),
      vi.fn(() => throwError(() => new EmptyError())),
    );
    expect(navigate).toHaveBeenCalledWith(['/login'], expect.anything());
    // Só a limpeza de antes de gravar o token; a do erro não acontece.
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('resposta sem token → volta com ?erro=google', async () => {
    const { navigate } = await run(vi.fn(() => of({})));
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { erro: 'google' },
      replaceUrl: true,
    });
  });
});
