import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { INVITE_JOIN_TIMEOUT_MS, InviteLanding } from './invite-landing';
import { inviteOnboardingGuard } from '../invite-onboarding/invite-onboarding.guard';
import { INVITE_RESUME_STATE_KEY, PENDING_INVITE_TOKEN_KEY } from '../invites/invite-session';
import { authInterceptor } from '../../services/auth.interceptor';
import { AddCompanyService } from '../../services/add-company.service';
import { CHECKOUT_PLAN_CODE_KEY } from '../../services/billing.service';
import { INVITE_ONBOARDING_TOKEN_KEY } from '../../services/invite-onboarding-token.store';
import { LoginService } from '../../services/loginService';
import { OwnerInviteCpfStore } from '../../services/owner-invite-cpf.store';
import { ThemeService } from '../../services/theme.service';
import { environment } from '../../../environments/environment';
import { InviteValidateResponse } from '../../types/invite-flow.types';

const API = environment.apiUrl;

/** `ngsw-bypass=1` rides along on every API call, so match on the bare URL. */
const byUrl = (url: string) => (r: { url: string }) => r.url === url;
const VALID_CPF = '529.982.247-25';
const VALID_CPF_DIGITS = '52998224725';

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
}

const pending = (overrides: Partial<InviteValidateResponse> = {}): InviteValidateResponse => ({
  state: 'PENDING',
  companyName: 'Locadora Alfa',
  roleLabel: 'Gerenciador',
  inviteeFirstName: 'Patrícia',
  accountKind: 'NEW',
  ...overrides,
});

/**
 * Real router, real interceptor, real session storage and the real component tree: only the
 * network (HttpTestingController) and the Google redirect (`window.location`) are faked.
 */
describe('InviteLanding (/convite)', () => {
  let harness: RouterTestingHarness;
  let backend: HttpTestingController;
  let router: Router;
  let loginWithGoogle: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    loginWithGoogle = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'invite/accept', redirectTo: 'convite', pathMatch: 'full' },
          { path: 'convite', component: InviteLanding },
          { path: 'convite/cadastro', canActivate: [inviteOnboardingGuard], children: [] },
          { path: 'convite/codigo', children: [] },
          { path: 'dashboard', children: [] },
          { path: 'proprietario', children: [] },
          { path: 'login', children: [] },
          { path: '', children: [] },
        ]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: LoginService, useValue: { loginWithGoogle } },
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  async function open(url: string, state?: Record<string, unknown>): Promise<void> {
    harness = await RouterTestingHarness.create();
    await router.navigateByUrl(url, state ? { state } : undefined);
    harness.detectChanges();
  }

  async function settle(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  const dom = () => harness.fixture.nativeElement as HTMLElement;
  const text = () => dom().textContent?.replace(/\s+/g, ' ') ?? '';

  function validateRequest(): TestRequest {
    return backend.expectOne(byUrl(`${API}/invites/validate`));
  }

  async function openWithValidate(
    response: InviteValidateResponse,
    url = '/convite?token=tok-123',
    state?: Record<string, unknown>,
  ): Promise<void> {
    await open(url, state);
    validateRequest().flush(response);
    await settle();
  }

  function typeCpf(value: string): HTMLInputElement {
    const input = dom().querySelector('input#invite-cpf') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    return input;
  }

  function submitForm(): void {
    (dom().querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    harness.detectChanges();
  }

  function acceptRequest(): TestRequest {
    return backend.expectOne(byUrl(`${API}/invites/accept`));
  }

  describe('token handling', () => {
    it('validates with the token from the query and removes it from the address bar at once', async () => {
      await openWithValidate(pending());
      await settle();

      expect(router.url).toBe('/convite');
      expect(TestBed.inject(Location).path(true)).toBe('/convite');
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
    });

    it('POSTs the token in the body (never in the URL) to /invites/validate', async () => {
      await open('/convite?token=tok-123');
      const req = validateRequest();
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ token: 'tok-123' });
      expect(req.request.url).not.toContain('tok-123');
      req.flush(pending());
    });

    it('reads the token from a #token= fragment too, and removes the fragment', async () => {
      await open('/convite#token=frag-456');
      const req = validateRequest();
      expect(req.request.body).toEqual({ token: 'frag-456' });
      req.flush(pending());
      await settle();

      expect(router.url).toBe('/convite');
      expect(TestBed.inject(Location).path(true)).toBe('/convite');
    });

    it('keeps the old e-mail link /invite/accept?token= working through the new page', async () => {
      await open('/invite/accept?token=old-link');
      const req = validateRequest();
      expect(req.request.body).toEqual({ token: 'old-link' });
      req.flush(pending());
      await settle();

      expect(router.url).toBe('/convite');
      expect(text()).toContain('convidou você');
    });

    it('shows its own screen when the link carries no token and nothing was stashed', async () => {
      await open('/convite');
      backend.expectNone(byUrl(`${API}/invites/validate`));
      expect(text()).toContain('Link de convite incompleto');
    });

    it('falls back to the stashed token (the Google round trip returns without one in the URL)', async () => {
      sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'stashed');
      await open('/convite');
      expect(validateRequest().request.body).toEqual({ token: 'stashed' });
    });
  });

  describe('validate states', () => {
    it('PENDING + NEW renders company, role, CPF field, primary action and the LGPD line', async () => {
      await openWithValidate(pending());

      expect(text()).toContain('Locadora Alfa convidou você');
      expect(text()).toContain('Gerenciador');
      expect(text()).toContain('Confirme seu CPF');
      expect(text()).toContain('Usamos o CPF para garantir que o convite é seu.');
      expect(text()).toContain('Aceitar convite');
      expect(text()).toContain('Ao aceitar, você concorda com os Termos de uso');
      expect(dom().querySelector('a[href="/termos-de-uso"]')).not.toBeNull();
      expect(dom().querySelector('a[href="/politica-de-privacidade"]')).not.toBeNull();
    });

    it('shows "Convidado por" only when the backend provides it', async () => {
      await openWithValidate(pending());
      expect(text()).not.toContain('Convidado por');
    });

    it('shows "Convidado por" when it is available', async () => {
      await openWithValidate(pending({ inviterName: 'Carla Mendes' }));
      expect(text()).toMatch(/Convidado por\s*Carla Mendes/);
    });

    it('uses a 16px CPF input with a 48px target (mobile first)', async () => {
      await openWithValidate(pending());
      const input = dom().querySelector('input#invite-cpf') as HTMLInputElement;
      // 23px and 64px tall in `invite-look.css`: above the iOS zoom and the touch minimums.
      expect(input.className).toContain('iv-input');
      expect(input.getAttribute('inputmode')).toBe('numeric');
    });

    const terminal: ReadonlyArray<[InviteValidateResponse['state'], string]> = [
      ['EXPIRED', 'Este convite expirou'],
      ['REVOKED', 'Este convite foi cancelado'],
      ['USED', 'Este convite já foi usado'],
    ];

    it.each(terminal)('%s renders its own screen and no CPF form', async (state, heading) => {
      await openWithValidate({ ...pending(), state, accountKind: undefined });
      expect(dom().querySelector('h1')?.textContent).toContain(heading);
      expect(dom().querySelector('input#invite-cpf')).toBeNull();
    });

    it.each(terminal)('%s forgets the invite, so the next Google sign-in opens the app', async (state) => {
      await openWithValidate({ ...pending(), state, accountKind: undefined });
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
    });

    it('USED offers the way back in (login)', async () => {
      await openWithValidate({ ...pending(), state: 'USED', accountKind: undefined });
      expect(dom().querySelector('a[href="/login"]')?.textContent).toContain('Entrar no MyCarsHub');
    });

    it('an unknown token (404 INVITE_NOT_FOUND) renders the not-found screen', async () => {
      await open('/convite?token=nope');
      validateRequest().flush(
        { code: 'INVITE_NOT_FOUND', message: 'x' },
        { status: 404, statusText: 'Not Found' },
      );
      await settle();
      expect(dom().querySelector('h1')?.textContent).toContain('Convite não encontrado');
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
    });

    it('a dead connection offers a retry that validates again', async () => {
      await open('/convite?token=tok-123');
      validateRequest().error(new ProgressEvent('error'));
      await settle();
      expect(text()).toContain('Não deu para verificar o convite');

      (Array.from(dom().querySelectorAll('button')).find((b) => b.textContent?.includes('Tentar de novo')) as HTMLButtonElement).click();
      validateRequest().flush(pending());
      await settle();
      expect(text()).toContain('convidou você');
    });
  });

  describe('CPF field', () => {
    beforeEach(async () => {
      await openWithValidate(pending());
    });

    it('masks the CPF as it is typed', () => {
      const input = typeCpf('52998224725');
      expect(input.value).toBe(VALID_CPF);
    });

    it('does not call the backend with a short CPF and says what is missing', () => {
      typeCpf('529.982');
      submitForm();
      backend.expectNone(byUrl(`${API}/invites/accept`));
      expect(text()).toContain('Faltou algum número do CPF');
    });

    it('does not call the backend with a CPF whose check digits are wrong', () => {
      typeCpf('111.111.111-11');
      submitForm();
      backend.expectNone(byUrl(`${API}/invites/accept`));
      expect(text()).toContain('Esse CPF não confere');
    });

    it('does not call the backend with an empty field', () => {
      submitForm();
      backend.expectNone(byUrl(`${API}/invites/accept`));
      expect(text()).toContain('Informe seu CPF.');
    });

    it('POSTs token and unmasked CPF, with no Authorization header', () => {
      sessionStorage.setItem('token', 'some-normal-session');
      typeCpf(VALID_CPF);
      submitForm();
      const req = acceptRequest();
      expect(req.request.body).toEqual({ token: 'tok-123', cpf: VALID_CPF_DIGITS });
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({}, { status: 500, statusText: 'x' });
    });

    it.each([
      [3, 'Este CPF não confere com o convite. Restam 3 tentativas.'],
      [1, 'Este CPF não confere com o convite. Resta 1 tentativa.'],
    ])('a wrong CPF with attemptsLeft=%i shows "%s" and keeps the form', async (attemptsLeft, expected) => {
      typeCpf(VALID_CPF);
      submitForm();
      acceptRequest().flush(
        { code: 'INVITE_CPF_MISMATCH', message: 'x', attemptsLeft },
        { status: 400, statusText: 'Bad Request' },
      );
      await settle();

      expect(text()).toContain(expected);
      expect(dom().querySelector('input#invite-cpf')).not.toBeNull();
    });

    it('attemptsLeft=0 locks the form', async () => {
      typeCpf(VALID_CPF);
      submitForm();
      acceptRequest().flush(
        { code: 'INVITE_CPF_MISMATCH', message: 'x', attemptsLeft: 0 },
        { status: 400, statusText: 'Bad Request' },
      );
      await settle();
      expect(text()).toContain('Muitas tentativas. Tente de novo em 30 minutos.');
    });

    it('423 INVITE_LOCKED shows the locked state: warning, disabled action, no more requests', async () => {
      typeCpf(VALID_CPF);
      submitForm();
      acceptRequest().flush(
        { code: 'INVITE_LOCKED', message: 'x' },
        { status: 423, statusText: 'Locked' },
      );
      await settle();

      expect(text()).toContain('Muitas tentativas. Tente de novo em 30 minutos.');
      const button = dom().querySelector('button[type="submit"]') as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button.textContent).toContain('Tente de novo em 30 minutos');

      submitForm();
      backend.expectNone(byUrl(`${API}/invites/accept`));
    });

    it('an owner invite (INVITE_EMAIL_CODE_REQUIRED) moves to the e-mail code page with the typed CPF', async () => {
      typeCpf(VALID_CPF);
      submitForm();
      acceptRequest().flush(
        { code: 'INVITE_EMAIL_CODE_REQUIRED', message: 'x' },
        { status: 400, statusText: 'Bad Request' },
      );
      await settle();

      expect(router.url).toBe('/convite/codigo');
      // The CPF travels in memory only: not in router state (history.state), URL or storage.
      expect(router.lastSuccessfulNavigation()?.extras.state).toBeUndefined();
      expect(router.url).not.toContain(VALID_CPF_DIGITS);
      expect(JSON.stringify(history.state ?? null)).not.toContain(VALID_CPF_DIGITS);
      expect(JSON.stringify({ ...sessionStorage })).not.toContain(VALID_CPF_DIGITS);
      expect(TestBed.inject(OwnerInviteCpfStore).take()).toBe(VALID_CPF_DIGITS);
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
    });

    it('409 INVITE_REQUIRES_SIGN_IN switches to the existing-account screen', async () => {
      typeCpf(VALID_CPF);
      submitForm();
      acceptRequest().flush(
        { code: 'INVITE_REQUIRES_SIGN_IN', message: 'x' },
        { status: 409, statusText: 'Conflict' },
      );
      await settle();

      expect(dom().querySelector('h1')?.textContent).toContain('Locadora Alfa convidou você');
      expect(text()).toContain('Aceitar convite');
      expect(text()).toContain('você entra com sua conta Google');
      expect(dom().querySelector('input#invite-cpf')).toBeNull();
    });

    const switchScreen: ReadonlyArray<[string, number, string]> = [
      ['INVITE_EXPIRED', 410, 'Este convite expirou'],
      ['INVITE_REVOKED', 410, 'Este convite foi cancelado'],
      ['INVITE_ALREADY_USED', 409, 'Este convite já foi usado'],
      ['INVITE_NOT_FOUND', 404, 'Convite não encontrado'],
    ];

    it.each(switchScreen)('%s on accept replaces the form with the matching screen', async (code, status, heading) => {
      typeCpf(VALID_CPF);
      submitForm();
      acceptRequest().flush({ code, message: 'x' }, { status, statusText: 'x' });
      await settle();
      expect(dom().querySelector('h1')?.textContent).toContain(heading);
    });

    const problems: ReadonlyArray<[string, number, string]> = [
      ['INVITE_ACCOUNT_DISABLED', 403, 'Esta conta está desativada'],
      ['INVITE_CPF_NOT_ON_FILE', 409, 'Não encontramos um CPF cadastrado para este convite'],
      ['INVITE_IDENTITY_CONFLICT', 409, 'entram em conflito com outro cadastro'],
      ['INVITE_ALREADY_MEMBER', 409, 'Você já faz parte de Locadora Alfa'],
      ['INVITE_DRIVER_NOT_REGISTERED', 409, 'ainda não tem cadastro de motorista em Locadora Alfa'],
    ];

    it.each(problems)('%s shows its own friendly copy', async (code, status, expected) => {
      typeCpf(VALID_CPF);
      submitForm();
      acceptRequest().flush({ code, message: 'raw backend text' }, { status, statusText: 'x' });
      await settle();
      expect(text()).toContain(expected);
      expect(text()).not.toContain('raw backend text');
    });
  });

  describe('accepting a NEW-account invite', () => {
    async function acceptWith(next: 'MANAGER_ONBOARDING' | 'DRIVER_ONBOARDING'): Promise<void> {
      sessionStorage.setItem('token', 'normal-session-of-someone-else');
      await openWithValidate(pending());
      typeCpf(VALID_CPF);
      submitForm();
      acceptRequest().flush({
        onboardingToken: 'onb-token',
        role: next === 'MANAGER_ONBOARDING' ? 'MANAGER' : 'DRIVER',
        roleLabel: 'Gerenciador',
        companyName: 'Locadora Alfa',
        next,
      });
      await settle();
    }

    it('stores the onboarding token in its OWN slot and leaves the normal session untouched', async () => {
      await acceptWith('MANAGER_ONBOARDING');

      expect(sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY)).toBe('onb-token');
      expect(sessionStorage.getItem('token')).toBe('normal-session-of-someone-else');
      expect(sessionStorage.getItem('selectedCompanyId')).toBeNull();
    });

    it('navigates to the manager onboarding and drops the stashed invite token', async () => {
      await acceptWith('MANAGER_ONBOARDING');

      expect(router.url).toBe('/convite/cadastro');
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
    });

    it('DRIVER_ONBOARDING goes to the same onboarding route (it renders the driver wizard)', async () => {
      await acceptWith('DRIVER_ONBOARDING');

      expect(router.url).toBe('/convite/cadastro');
      expect(sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY)).toBe('onb-token');
      expect(text()).not.toContain('em breve');
    });

    it('shows the invitee e-mail next to company and role', async () => {
      await openWithValidate(pending({ email: 'patricia@exemplo.com.br' }));
      expect(dom().querySelector('h1')?.textContent).toContain('Locadora Alfa');
      expect(text()).toContain('Você entra como Gerenciador.');
      expect(text()).toMatch(/E-mail\s*patricia@exemplo\.com\.br/);
    });

    it('does not render an empty e-mail row when the backend sends none', async () => {
      await openWithValidate(pending());
      expect(dom().querySelector('[data-testid="invite-email"]')).toBeNull();
    });
  });

  describe('existing account', () => {
    const acceptButton = () =>
      Array.from(dom().querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Aceitar convite'),
      ) as HTMLButtonElement;

    const memberResponse = (companyToken: string) => ({
      accessToken: companyToken,
      role: 'MANAGER',
      roleLabel: 'Gerenciador',
      companyName: 'Locadora Alfa',
      next: 'COMPANY_HOME',
    });

    const companyJwt = () => jwt({ companyId: 'co-9', role: 'MANAGER', exp: 4_000_000_000 });

    async function resumeFromGoogle(
      response: InviteValidateResponse = pending({ accountKind: 'EXISTING' }),
    ): Promise<void> {
      sessionStorage.setItem('token', jwt({ sub: 'u1', exp: 4_000_000_000 }));
      sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');
      await open('/convite', { [INVITE_RESUME_STATE_KEY]: true });
      validateRequest().flush(response);
      await settle();
    }

    const memberRequest = () => backend.expectOne(byUrl(`${API}/invites/accept-as-member`));

    it('the FIRST action is "Aceitar convite"; Google is the step after it, and the copy says so', async () => {
      await openWithValidate(pending({ accountKind: 'EXISTING' }));

      expect(dom().querySelector('h1')?.textContent).toContain('Locadora Alfa convidou você');
      expect(text()).toContain('Depois de aceitar, você entra com sua conta Google');
      expect(text()).not.toContain('Você já tem conta');
      expect(text()).not.toContain('Entrar com Google');

      const buttons = Array.from(dom().querySelectorAll('button'));
      expect(buttons).toHaveLength(1);
      expect(buttons[0].textContent).toContain('Aceitar convite');
      // The orange, 58px action (the white, soft and quiet ones carry a second class).
      expect(buttons[0].className).toContain('iv-btn');
      expect(buttons[0].className).not.toMatch(/iv-btn-(white|soft|quiet)/);
    });

    it('shows the invitee e-mail in the summary with company and role', async () => {
      await openWithValidate(pending({ accountKind: 'EXISTING', email: 'patricia@exemplo.com.br' }));
      expect(dom().querySelector('h1')?.textContent).toContain('Locadora Alfa');
      expect(text()).toContain('Você entra como Gerenciador.');
      expect(text()).toMatch(/E-mail\s*patricia@exemplo\.com\.br/);
    });

    it('a logged-out tab: the click stashes the token and hands the tab to Google', async () => {
      await openWithValidate(pending({ accountKind: 'EXISTING' }));

      sessionStorage.removeItem(PENDING_INVITE_TOKEN_KEY);
      acceptButton().click();

      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
      expect(loginWithGoogle).toHaveBeenCalledTimes(1);
      backend.expectNone(byUrl(`${API}/invites/accept-as-member`));
    });

    it('a tab already signed in as ANOTHER account still goes through Google', async () => {
      sessionStorage.setItem(
        'token',
        jwt({ sub: 'u2', email: 'outra@pessoa.com', exp: 4_000_000_000 }),
      );
      await openWithValidate(pending({ accountKind: 'EXISTING', email: 'patricia@exemplo.com.br' }));

      acceptButton().click();

      expect(loginWithGoogle).toHaveBeenCalledTimes(1);
      backend.expectNone(byUrl(`${API}/invites/accept-as-member`));
    });

    it('a tab signed in as the invitee accepts directly, without Google, and enters the company', async () => {
      const mine = jwt({ sub: 'u1', email: 'Patricia@Exemplo.com.br', exp: 4_000_000_000 });
      const companyToken = companyJwt();
      sessionStorage.setItem('token', mine);
      await openWithValidate(pending({ accountKind: 'EXISTING', email: 'patricia@exemplo.com.br' }));

      acceptButton().click();
      harness.detectChanges();

      const req = memberRequest();
      expect(req.request.body).toEqual({ token: 'tok-123' });
      expect(req.request.headers.get('Authorization')).toBe(`Bearer ${mine}`);
      expect(loginWithGoogle).not.toHaveBeenCalled();
      expect(dom().querySelector('h1')?.textContent).toContain('Aceitando convite');

      req.flush(memberResponse(companyToken));
      await settle();

      expect(sessionStorage.getItem('token')).toBe(companyToken);
      expect(sessionStorage.getItem('selectedCompanyId')).toBe('co-9');
      expect(router.url).toBe('/dashboard');
    });

    it('the invitee whose token the local clock calls expired goes through Google (advisory, never a loop)', async () => {
      sessionStorage.setItem(
        'token',
        jwt({ sub: 'u1', email: 'patricia@exemplo.com.br', exp: Math.floor(Date.now() / 1000) - 60 }),
      );
      await openWithValidate(pending({ accountKind: 'EXISTING', email: 'patricia@exemplo.com.br' }));

      acceptButton().click();

      expect(loginWithGoogle).toHaveBeenCalledTimes(1);
      backend.expectNone(byUrl(`${API}/invites/accept-as-member`));
    });

    it('without an invite e-mail the shortcut is not taken (nothing to compare)', async () => {
      sessionStorage.setItem(
        'token',
        jwt({ sub: 'u1', email: 'patricia@exemplo.com.br', exp: 4_000_000_000 }),
      );
      await openWithValidate(pending({ accountKind: 'EXISTING' }));

      acceptButton().click();

      expect(loginWithGoogle).toHaveBeenCalledTimes(1);
      backend.expectNone(byUrl(`${API}/invites/accept-as-member`));
    });

    it('after the Google login the page finishes on its own: stored token, Google session, then into the company', async () => {
      const googleSession = jwt({ sub: 'u1', exp: 4_000_000_000 });
      const companyToken = jwt({
        sub: 'u1',
        email: 'patricia@exemplo.com.br',
        name: 'Patricia Lima',
        companyId: 'co-9',
        role: 'MANAGER',
        exp: 4_000_000_000,
      });
      sessionStorage.setItem('token', googleSession);
      sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');

      await open('/convite', { [INVITE_RESUME_STATE_KEY]: true });
      validateRequest().flush(pending({ accountKind: 'EXISTING' }));
      await settle();

      const req = memberRequest();
      expect(req.request.body).toEqual({ token: 'tok-123' });
      expect(req.request.headers.get('Authorization')).toBe(`Bearer ${googleSession}`);
      req.flush(memberResponse(companyToken));
      await settle();

      expect(sessionStorage.getItem('token')).toBe(companyToken);
      expect(sessionStorage.getItem('selectedCompanyId')).toBe('co-9');
      expect(sessionStorage.getItem('selectedCompanyName')).toBe('Locadora Alfa');
      expect(sessionStorage.getItem('selectedRole')).toBe('MANAGER');
      expect(sessionStorage.getItem('onboardingCompleted')).toBe('true');
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
      // `/auth/me` is skipped on this path: the identity comes from the token's own claims.
      expect(sessionStorage.getItem('id')).toBe('u1');
      expect(sessionStorage.getItem('email')).toBe('patricia@exemplo.com.br');
      expect(sessionStorage.getItem('name')).toBe('Patricia Lima');
      expect(router.url).toBe('/dashboard');
    });

    it('the resume flag in history.state alone is enough (the router may have dropped currentNavigation)', async () => {
      const nav = vi.spyOn(router, 'currentNavigation').mockReturnValue(null);
      const state = vi
        .spyOn(history, 'state', 'get')
        .mockReturnValue({ [INVITE_RESUME_STATE_KEY]: true });
      try {
        sessionStorage.setItem('token', jwt({ sub: 'u1', exp: 4_000_000_000 }));
        sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');
        await open('/convite');
        validateRequest().flush(pending({ accountKind: 'EXISTING' }));
        await settle();

        memberRequest().flush(memberResponse(companyJwt()));
        await settle();
        expect(router.url).toBe('/dashboard');
      } finally {
        nav.mockRestore();
        state.mockRestore();
      }
    });

    it('a VEHICLE_OWNER invite accepted with Google opens the owner area, not /dashboard', async () => {
      const ownerToken = jwt({ sub: 'u1', companyId: 'co-9', role: 'VEHICLE_OWNER', exp: 4_000_000_000 });
      await resumeFromGoogle();
      memberRequest().flush({ ...memberResponse(ownerToken), role: 'VEHICLE_OWNER' });
      await settle();
      expect(router.url).toBe('/proprietario');
    });

    it('without the resume flag a logged-in tab does NOT auto-accept (someone may just be browsing)', async () => {
      sessionStorage.setItem('token', jwt({ sub: 'u1', exp: 4_000_000_000 }));
      await openWithValidate(pending({ accountKind: 'EXISTING' }));

      backend.expectNone(byUrl(`${API}/invites/accept-as-member`));
      expect(text()).toContain('Aceitar convite');
    });

    it('INVITE_EMAIL_MISMATCH offers to switch the Google account', async () => {
      await resumeFromGoogle();

      memberRequest().flush(
        { code: 'INVITE_EMAIL_MISMATCH', message: 'x' },
        { status: 403, statusText: 'Forbidden' },
      );
      await settle();

      expect(text()).toContain('Este convite foi enviado para outro e-mail');
      expect(text()).toContain('Entrar com outra conta Google');
      // The Google session was NOT replaced by a failed attempt.
      expect(sessionStorage.getItem('token')).not.toBeNull();
    });

    it('INVITE_EMAIL_NOT_VERIFIED says to sign in again with the invited e-mail, with no retry, and the button restarts Google', async () => {
      await resumeFromGoogle();

      memberRequest().flush(
        { code: 'INVITE_EMAIL_NOT_VERIFIED', message: 'x' },
        { status: 403, statusText: 'Forbidden' },
      );
      await settle();

      expect(text()).toContain('Entre de novo com a sua conta Google deste e-mail');
      expect(text()).not.toContain('Tente novamente');
      expect(text()).not.toContain('Tentar de novo');
      expect(text()).not.toContain('Ir para o login');
      const switchButton = Array.from(dom().querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Entrar com outra conta Google'),
      ) as HTMLButtonElement;
      expect(switchButton).toBeTruthy();

      switchButton.click();

      expect(loginWithGoogle).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
    });

    it('INVITE_GOOGLE_ACCOUNT_REQUIRED (a dead session) asks for the Google sign-in and comes back to this invite', async () => {
      await resumeFromGoogle();
      memberRequest().flush(
        { code: 'INVITE_GOOGLE_ACCOUNT_REQUIRED', message: 'x' },
        { status: 403, statusText: 'Forbidden' },
      );
      await settle();

      expect(text()).toContain('Para aceitar este convite, entre com uma conta Google.');
      expect(text()).not.toContain('Entrar com outra conta Google');
      const signIn = Array.from(dom().querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Entrar com o Google'),
      ) as HTMLButtonElement;
      signIn.click();

      expect(loginWithGoogle).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
    });

    it('the session ended while the page was open: nothing is sent, Google is asked and the invite stays', async () => {
      await openWithValidate(pending({ accountKind: 'EXISTING' }));
      sessionStorage.removeItem('token');
      const page = harness.routeDebugElement?.componentInstance as InviteLanding;
      page['joinAsMember']();
      harness.detectChanges();

      backend.expectNone(byUrl(`${API}/invites/accept-as-member`));
      expect(text()).toContain('Entrar com o Google');
      expect(text()).toContain('Para aceitar este convite, entre com uma conta Google.');
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
    });

    describe('never an endless spinner', () => {
      it('a DRIVER with a pending registration gets an onboarding token and no access token: it goes to the onboarding and keeps the Google session', async () => {
        await resumeFromGoogle();
        const googleSession = sessionStorage.getItem('token');

        memberRequest().flush({
          onboardingToken: 'onb-token',
          role: 'DRIVER',
          roleLabel: 'Motorista',
          companyName: 'Locadora Alfa',
          next: 'DRIVER_ONBOARDING',
        });
        await settle();

        expect(router.url).toBe('/convite/cadastro');
        expect(sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY)).toBe('onb-token');
        expect(sessionStorage.getItem('token')).toBe(googleSession);
        expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
      });

      it('a response with no credential at all shows a problem with a retry, and never stores "undefined"', async () => {
        await resumeFromGoogle();
        const googleSession = sessionStorage.getItem('token');

        memberRequest().flush({
          role: 'MANAGER',
          roleLabel: 'G',
          companyName: 'Locadora Alfa',
          next: 'COMPANY_HOME',
        });
        await settle();

        expect(text()).toContain('Não foi possível aceitar o convite');
        expect(text()).toContain('Tentar de novo');
        expect(sessionStorage.getItem('token')).toBe(googleSession);
      });

      it('a 500 on accept-as-member ends on the problem screen with a retry that tries again', async () => {
        await resumeFromGoogle();

        memberRequest().flush({}, { status: 500, statusText: 'Server Error' });
        await settle();

        expect(text()).toContain('Não foi possível aceitar o convite');
        const retry = Array.from(dom().querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Tentar de novo'),
        ) as HTMLButtonElement;
        retry.click();
        // The resume flag survives the retry: it finishes the join instead of asking Google again.
        validateRequest().flush(pending({ accountKind: 'EXISTING' }));
        await settle();
        memberRequest().flush(memberResponse(companyJwt()));
        await settle();

        expect(router.url).toBe('/dashboard');
        expect(loginWithGoogle).not.toHaveBeenCalled();
      });

      it('a call that never answers stops spinning after the hard timeout and offers a retry', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
          await resumeFromGoogle();
          memberRequest();
          expect(dom().querySelector('h1')?.textContent).toContain('Aceitando convite');

          vi.advanceTimersByTime(INVITE_JOIN_TIMEOUT_MS + 1);
          await settle();

          expect(text()).toContain('Não foi possível aceitar o convite');
          expect(text()).toContain('demorou mais do que o esperado');
          expect(text()).toContain('Tentar de novo');
        } finally {
          vi.useRealTimers();
        }
      });

      it('a navigation the guards refuse lands on a screen of its own: the invite WAS accepted', async () => {
        router.resetConfig([
          { path: 'convite', component: InviteLanding },
          { path: 'dashboard', canActivate: [() => false], children: [] },
        ]);
        await resumeFromGoogle();

        memberRequest().flush(memberResponse(companyJwt()));
        await settle();

        expect(dom().querySelector('h1')?.textContent).toContain(
          'Você já faz parte de Locadora Alfa',
        );
        const go = Array.from(dom().querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Continuar'),
        );
        expect(go).toBeDefined();
        expect(text()).not.toContain('Aceitando convite');
      });

      it('a navigation that throws (redirect storm, broken guard) ends on the same screen, not on the spinner', async () => {
        router.resetConfig([
          { path: 'convite', component: InviteLanding },
          {
            path: 'dashboard',
            canActivate: [
              () => {
                throw new Error('guard exploded');
              },
            ],
            children: [],
          },
        ]);
        await resumeFromGoogle();

        memberRequest().flush(memberResponse(companyJwt()));
        await settle();

        expect(dom().querySelector('h1')?.textContent).toContain(
          'Você já faz parte de Locadora Alfa',
        );
      });
    });
  });

  /**
   * Owner invite of a company added through "Adicionar locadora": Google only (the CPF accept
   * answers 409 for it), "Recusar convite" before the accept, and the card payment after it.
   */
  describe('owner invite of an added company', () => {
    const ADDITIONAL = {
      companyName: 'Locadora Rota Sul',
      planCode: 'PRO_MONTHLY_STRIPE',
      discountedPrice: 134.91,
      payer: 'OWNER' as const,
      companyDocumentMasked: '**.***.***/****-81',
      companyCity: 'Itapevi',
      companyUf: 'SP',
      companyAddress: null,
      creatorName: 'Marcos Silva',
      discountPercent: 10,
    };
    const ownerInvite = (accountKind: 'NEW' | 'EXISTING' = 'NEW') =>
      pending({
        companyName: 'Locadora Rota Sul',
        roleLabel: 'Proprietário',
        accountKind,
        email: 'joao@rotasul.com.br',
        additional: ADDITIONAL,
      });
    const declineRequest = () => backend.expectOne(byUrl(`${API}/invites/decline`));
    const button = (id: string) => dom().querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);

    it('a NEW account is never offered the CPF: only Google, with the hint, and the masked company', async () => {
      await openWithValidate(ownerInvite('NEW'));

      expect(dom().querySelector('input#invite-cpf')).toBeNull();
      expect(dom().querySelector('h1')?.textContent).toContain('A Locadora Rota Sul é sua');
      expect(text()).toContain(
        'Para aceitar, entre com uma conta Google — qualquer e-mail pode virar uma conta Google.',
      );
      expect(text()).toContain('Marcos Silva cadastrou a Locadora Rota Sul');
      expect(dom().querySelector('[data-testid="owner-document"]')?.textContent?.trim()).toBe('**.***.***/****-81');
      expect(text()).toMatch(/CNPJ\s*\*\*\./);
      expect(dom().querySelector('[data-testid="owner-address"]')?.textContent?.trim()).toBe('Itapevi/SP');
      expect(dom().querySelector('[data-testid="owner-monthly"]')?.textContent?.trim()).toBe('R$ 134,91/mês');
      expect(text()).toContain('(10% de desconto enquanto Marcos Silva administrar)');

      const labels = Array.from(dom().querySelectorAll('button')).map((b) => b.textContent?.trim());
      expect(labels).toEqual(['Entrar com Google', 'Recusar convite']);
    });

    it('"Entrar com Google" stashes the token and hands the tab to Google, whatever accountKind says', async () => {
      await openWithValidate(ownerInvite('NEW'));
      sessionStorage.removeItem(PENDING_INVITE_TOKEN_KEY);
      button('owner-accept')!.click();
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
      expect(loginWithGoogle).toHaveBeenCalledTimes(1);
      backend.expectNone(byUrl(`${API}/invites/accept`));
    });

    it('"Recusar convite" POSTs the token in the BODY to /invites/decline and ends on "Convite recusado"', async () => {
      await openWithValidate(ownerInvite());
      button('owner-decline')!.click();
      harness.detectChanges();

      const req = declineRequest();
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ token: 'tok-123' });
      expect(req.request.url).not.toContain('tok-123');
      req.flush(null, { status: 204, statusText: 'No Content' });
      await settle();

      expect(dom().querySelector('[data-testid="invite-declined"]')).not.toBeNull();
      expect(text()).toContain('Você não entrou na Locadora Rota Sul.');
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
    });

    it('a refusal of an invite already accepted shows the "used" screen', async () => {
      await openWithValidate(ownerInvite());
      button('owner-decline')!.click();
      declineRequest().flush(
        { code: 'INVITE_ALREADY_USED', message: 'x' },
        { status: 409, statusText: 'Conflict' },
      );
      await settle();
      expect(dom().querySelector('[data-testid="invite-declined"]')).toBeNull();
      expect(dom().querySelector('[data-testid="invite-owner"]')).toBeNull();
    });

    it('back from Google: accept-as-member answers ADDITIONAL_COMPANY and the owner who pays lands on "Pagamento"', async () => {
      const goToCheckout = vi
        .spyOn(TestBed.inject(AddCompanyService), 'goToCheckout')
        .mockImplementation(() => undefined);
      sessionStorage.setItem('token', jwt({ sub: 'u1', exp: 4_000_000_000 }));
      sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');
      await open('/convite', { [INVITE_RESUME_STATE_KEY]: true });
      validateRequest().flush(ownerInvite('NEW'));
      await settle();

      backend.expectOne(byUrl(`${API}/invites/accept-as-member`)).flush({
        accessToken: jwt({ companyId: 'co-new', role: 'OWNER', exp: 4_000_000_000 }),
        role: 'OWNER',
        roleLabel: 'Proprietário',
        companyName: 'Locadora Rota Sul',
        next: 'ADDITIONAL_COMPANY',
        additional: {
          ...ADDITIONAL,
          companyAddress: 'Avenida Rio Branco, 1200, Galpão 2 – Centro – Itapevi/SP – CEP 06653-020',
        },
      });
      await settle();

      expect(dom().querySelector('[data-testid="invite-owner-payment"]')).not.toBeNull();
      expect(dom().querySelector('[data-testid="owner-payment-address"]')?.textContent?.trim()).toBe(
        'Avenida Rio Branco, 1200, Galpão 2 – Centro – Itapevi/SP – CEP 06653-020',
      );
      expect(text()).toContain('No nome da locadora: CNPJ **.***.***/****-81');
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
      expect(text()).not.toMatch(/pix/i);

      button('owner-pay-card')!.click();
      harness.detectChanges();
      const req = backend.expectOne(byUrl(`${API}/companies/co-new/additional/checkout`));
      expect(req.request.method).toBe('POST');
      req.flush({ checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_owner' });
      expect(goToCheckout).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_owner');
      expect(sessionStorage.getItem(CHECKOUT_PLAN_CODE_KEY)).toBe('PRO_MONTHLY_STRIPE');
    });

    it('ADDITIONAL_COMPANY when the creator pays: straight into the app', async () => {
      sessionStorage.setItem('token', jwt({ sub: 'u1', exp: 4_000_000_000 }));
      sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');
      await open('/convite', { [INVITE_RESUME_STATE_KEY]: true });
      validateRequest().flush(ownerInvite('EXISTING'));
      await settle();

      backend.expectOne(byUrl(`${API}/invites/accept-as-member`)).flush({
        accessToken: jwt({ companyId: 'co-new', role: 'OWNER', exp: 4_000_000_000 }),
        role: 'OWNER',
        roleLabel: 'Proprietário',
        companyName: 'Locadora Rota Sul',
        next: 'ADDITIONAL_COMPANY',
        additional: { ...ADDITIONAL, payer: 'ME' },
      });
      await settle();
      expect(router.url).toBe('/dashboard');
    });
  });

  describe('vehicle owner invite (roleCode VEHICLE_OWNER)', () => {
    afterEach(() => {
      TestBed.inject(ThemeService).setPreference('system');
      document.documentElement.classList.remove('dark');
    });

    const owner = () => dom().querySelector('app-owner-invite-form') as HTMLElement | null;
    const google = () => dom().querySelector<HTMLButtonElement>('[data-testid="owner-invite-google"]');
    const cpfInput = () => dom().querySelector('input#invite-cpf');

    it('opens its own dark screen: logo, "Passo 1 de 3", the company, and a dark <html>', async () => {
      TestBed.inject(ThemeService).setPreference('light');
      await openWithValidate(pending({ roleCode: 'VEHICLE_OWNER', roleLabel: 'Proprietário' }));
      expect(owner()?.classList.contains('dark')).toBe(true);
      expect(owner()?.querySelector('img')?.getAttribute('src')).toBe(
        'svg/logo-my-cars-hub-complete-dark.svg',
      );
      expect(text()).toContain('Passo 1 de 3');
      expect(dom().querySelector('[data-owner-invite-summary]')?.textContent).toContain('Locadora Alfa');
      expect(dom().querySelector('[data-testid="invite-summary"]')).toBeNull();
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    it('closed and error screens of an owner invite are dark too (after validate)', async () => {
      TestBed.inject(ThemeService).setPreference('light');
      await openWithValidate(pending({ state: 'EXPIRED', roleCode: 'VEHICLE_OWNER' }));
      const main = dom().querySelector('[data-invite-main]') as HTMLElement;
      expect(text()).toContain('Este convite expirou');
      expect(main.classList.contains('dark')).toBe(true);
      expect(main.classList.contains('bg-canvas')).toBe(true);
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    it('a member invite is dark on its closed screens too, as every invite', async () => {
      await openWithValidate(pending({ state: 'EXPIRED' }));
      const main = dom().querySelector('[data-invite-main]') as HTMLElement;
      expect(main.classList.contains('dark')).toBe(true);
      expect(main.classList.contains('bg-canvas')).toBe(true);
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    it('a missing roleCode (older backend) keeps the member form', async () => {
      await openWithValidate(pending());
      expect(owner()).toBeNull();
      expect(dom().querySelector('app-invite-welcome')).not.toBeNull();
      // The access is said by its name only: nothing is promised about an unknown role.
      expect(text()).toContain('Você entra como Gerenciador.');
      expect(text()).not.toContain('Cuidar da frota');
    });

    it('another role keeps the member form', async () => {
      await openWithValidate(pending({ roleCode: 'MANAGER' }));
      expect(owner()).toBeNull();
    });

    it('a person of the team reads the access, what it opens, and which Google account to use', async () => {
      await openWithValidate(
        pending({ roleCode: 'STAFF', roleLabel: 'Financeiro', email: 'ana@exemplo.com' }),
      );
      const access = dom().querySelector('[data-testid="invite-team-access"]')?.textContent ?? '';
      expect(access).toContain('Financeiro');
      expect(access).toContain('Você vê e mexe só no que Locadora Alfa liberou para você.');
      expect(text()).toContain('entre com a conta Google de ana@exemplo.com');
      expect(text()).not.toContain('Não precisa de conta Google');
      expect(text()).not.toContain('Fechar aluguéis');
      expect(dom().querySelectorAll('button').length).toBe(1);
    });

    it('a person of the team who already has an account accepts with one button and no CPF', async () => {
      await openWithValidate(
        pending({
          roleCode: 'STAFF',
          roleLabel: 'Financeiro',
          accountKind: 'EXISTING',
          email: 'ana@exemplo.com',
        }),
      );
      expect(dom().querySelector('#invite-cpf')).toBeNull();
      expect(dom().querySelectorAll('button').length).toBe(1);
      expect(text()).toContain('você entra com sua conta Google de ana@exemplo.com');
    });

    it('the same CPF accept runs from the dark screen and moves to the e-mail code page', async () => {
      await openWithValidate(pending({ roleCode: 'VEHICLE_OWNER' }));
      typeCpf(VALID_CPF);
      submitForm();
      const req = acceptRequest();
      expect(req.request.body).toEqual({ token: 'tok-123', cpf: VALID_CPF_DIGITS });
      req.flush({ code: 'INVITE_EMAIL_CODE_REQUIRED', message: 'x' }, { status: 400, statusText: 'x' });
      await settle();
      expect(router.url).toBe('/convite/codigo');
      expect(TestBed.inject(OwnerInviteCpfStore).take()).toBe(VALID_CPF_DIGITS);
    });

    it('a short CPF is not sent; the locked state disables the action on the dark screen too', async () => {
      await openWithValidate(pending({ roleCode: 'VEHICLE_OWNER' }));
      typeCpf('123');
      submitForm();
      backend.expectNone(byUrl(`${API}/invites/accept`));
      typeCpf(VALID_CPF);
      submitForm();
      acceptRequest().flush({ code: 'INVITE_LOCKED', message: 'x' }, { status: 423, statusText: 'x' });
      await settle();
      expect(dom().querySelector('[data-owner-invite-locked]')).not.toBeNull();
      const button = dom().querySelector('[data-testid="owner-invite-submit"]') as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      // The backend refuses both ways while the invite is locked.
      expect(google()?.disabled).toBe(true);
    });

    /** The rental company may not have this owner's CPF, and only the server knows it. */
    it('every new owner may enter with Google, and the page says nothing about a CPF on file', async () => {
      await openWithValidate(pending({ roleCode: 'VEHICLE_OWNER', email: 'antonio@exemplo.com' }));
      expect(google()?.textContent).toContain('Entrar com Google');
      expect(google()?.querySelector('img')?.getAttribute('src')).toBe('png/google-logo.png');
      expect(cpfInput()).not.toBeNull();
      // Which Google account to pick: the one the invite was sent to.
      expect(dom().querySelector('[data-owner-invite-summary]')?.textContent).toContain('antonio@exemplo.com');
      expect(text()).not.toMatch(/cadastr|CNPJ/i);
    });

    it('the terms notice is read before either way in, once', async () => {
      await openWithValidate(pending({ roleCode: 'VEHICLE_OWNER' }));
      expect(text().match(/você concorda/g)).toHaveLength(1);
      const notice = dom().querySelector('[data-owner-invite-terms]') as HTMLElement;
      expect(notice.textContent).toContain('Ao entrar com Google ou continuar com o CPF, você concorda');
      expect(Array.from(notice.querySelectorAll('a'), (a) => a.getAttribute('href'))).toEqual([
        '/termos-de-uso',
        '/politica-de-privacidade',
      ]);
      expect(notice.nextElementSibling).toBe(google());
      expect(notice.compareDocumentPosition(cpfInput() as Element)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });

    it('the steps belong to the CPF way only: Google skips the other two', async () => {
      await openWithValidate(pending({ roleCode: 'VEHICLE_OWNER' }));
      const steps = dom().querySelectorAll('app-owner-journey-steps');
      expect(steps).toHaveLength(1);
      expect(steps[0].closest('form')).toBe(cpfInput()?.closest('form'));
      expect(google()?.closest('form')).toBeNull();
    });

    it('"Entrar com Google" keeps the invite in this tab and takes the route of the login', async () => {
      await openWithValidate(pending({ roleCode: 'VEHICLE_OWNER' }));
      sessionStorage.removeItem(PENDING_INVITE_TOKEN_KEY);
      google()?.click();
      harness.detectChanges();
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
      expect(loginWithGoogle).toHaveBeenCalledTimes(1);
      expect(google()?.disabled).toBe(true);
      expect(google()?.textContent).toContain('Redirecionando…');
      backend.expectNone(byUrl(`${API}/invites/accept`));

      // "Back" from the page of Google restores this one as it was left.
      window.dispatchEvent(new Event('pageshow'));
      harness.detectChanges();
      expect(google()?.disabled).toBe(false);
    });

    async function backFromGoogle(overrides: Partial<InviteValidateResponse>): Promise<void> {
      sessionStorage.setItem('token', jwt({ sub: 'u2', exp: 4_000_000_000 }));
      sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');
      await open('/convite', { [INVITE_RESUME_STATE_KEY]: true });
      validateRequest().flush(pending(overrides));
      await settle();
    }

    async function refuseAccount(): Promise<void> {
      backend
        .expectOne(byUrl(`${API}/invites/accept-as-member`))
        .flush({ code: 'INVITE_EMAIL_MISMATCH', message: 'x' }, { status: 403, statusText: 'x' });
      await settle();
    }

    it('back with ANOTHER Google account (the invite still reads as NEW): says so, and the CPF is one tap away', async () => {
      await backFromGoogle({ roleCode: 'VEHICLE_OWNER', accountKind: 'NEW' });
      await refuseAccount();
      expect(text()).toContain('Este convite foi enviado para outro e-mail');
      expect(text()).toContain('Entrar com outra conta Google');
      dom().querySelector<HTMLButtonElement>('[data-testid="owner-use-cpf"]')?.click();
      harness.detectChanges();
      expect(cpfInput()).not.toBeNull();
      expect(google()).not.toBeNull();
    });

    it('an owner who already has an account is not sent to the CPF (the server would refuse it)', async () => {
      await backFromGoogle({ roleCode: 'VEHICLE_OWNER', accountKind: 'EXISTING' });
      await refuseAccount();
      expect(text()).toContain('Entrar com outra conta Google');
      expect(dom().querySelector('[data-testid="owner-use-cpf"]')).toBeNull();
    });

    it('a new MANAGER back from a Google login still gets the CPF form, and no Google button', async () => {
      await backFromGoogle({ roleCode: 'MANAGER', accountKind: 'NEW' });
      backend.expectNone(byUrl(`${API}/invites/accept-as-member`));
      expect(cpfInput()).not.toBeNull();
      expect(google()).toBeNull();
    });
  });
});

