import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { authInterceptor } from '../../services/auth.interceptor';
import { errorInterceptor } from '../../services/error.interceptor';
import { INVITE_ONBOARDING_TOKEN_KEY } from '../../services/invite-onboarding-token.store';
import { jwt } from '../../services/staff-access.testing';
import { TenantResetRegistry } from '../../services/tenant-reset.registry';
import { GoogleLogin } from '../google-login/google-login';
import { onboardingCompleteGuard, onboardingGuard } from '../onboarding/onboarding.guard';
import { inviteOnboardingGuard } from './invite-onboarding.guard';
import { ManagerOnboarding } from './manager-onboarding';

@Component({ template: 'página' })
class Page {}

const API = environment.apiUrl;
const COMPANY = 'c-1';
const SESSION = jwt({ sub: 'u1', email: 'ana@exemplo.com' });
const inviteToken = (n: number, sub = 'u1') => jwt({ sub, companyId: COMPANY, n });
const REGISTRATION = {
  companyName: 'Locadora Alfa',
  role: 'MANAGER',
  roleLabel: 'Gerenciador',
  identityEditable: true,
  prefill: { name: 'Ana Souza', phoneMasked: '11987654321', emailMasked: 'a***@exemplo.com' },
};

/** FIX-1096 / FIX-1109: the whole way of an invite left halfway, with the real guards and interceptors. */
describe('an invite left halfway', () => {
  let http: HttpTestingController;
  let router: Router;
  let harness: RouterTestingHarness;

  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem('token', SESSION);
    sessionStorage.setItem('onboardingCompleted', 'false');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'convite/cadastro',
            canActivate: [inviteOnboardingGuard],
            component: ManagerOnboarding,
          },
          { path: 'veiculos', canActivate: [onboardingGuard], component: Page },
          { path: 'onboarding', canActivate: [onboardingCompleteGuard], component: Page },
          { path: 'dashboard', component: Page },
          { path: 'login', component: GoogleLogin },
        ]),
        provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });
  afterEach(() => {
    try {
      http.verify();
    } finally {
      sessionStorage.clear();
      TestBed.resetTestingModule();
    }
  });

  const dom = () => harness.fixture.nativeElement as HTMLElement;
  const text = () => dom().textContent?.replace(/\s+/g, ' ') ?? '';
  const button = (label: string) =>
    Array.from(dom().querySelectorAll('button')).find((b) => b.textContent?.includes(label));
  const loginLink = () => dom().querySelector('a[href="/login"]');
  const slot = () => sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY);

  /** Not `whenStable`: it would wait for the requests these specs answer one by one. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 2; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      harness.detectChanges();
    }
  }

  /** A hard reload (or a link) on `url`. */
  async function reload(url: string): Promise<void> {
    harness = await RouterTestingHarness.create();
    void router.navigateByUrl(url);
    await settle();
  }

  const one = (path: string) =>
    http.expectOne((r) => r.url.split('?')[0] === `${API}${path}`, path);
  async function answer(path: string, body: object, status = 200): Promise<void> {
    one(path).flush(body, { status, statusText: status === 200 ? 'OK' : 'x' });
    await settle();
  }
  const noCompanyYet = () => answer('/onboarding', {}, 404);
  const invitedAs = (role: string) =>
    answer('/auth/me', {
      id: 'u1',
      systemRole: 'USER',
      hasCompletedOnboarding: false,
      companies: [],
      memberships: [
        { companyId: COMPANY, companyName: 'Locadora Alfa', role, status: 'ONBOARDING' },
      ],
    });
  const newToken = (n: number) =>
    answer(`/auth/select-company/${COMPANY}`, {
      token: inviteToken(n),
      kind: 'INVITE_ONBOARDING',
      next: 'MANAGER_ONBOARDING',
    });
  const refuse = (status: number) =>
    answer(`/auth/select-company/${COMPANY}`, { message: 'texto do servidor' }, status);
  const registration = () => answer('/invite-onboarding', REGISTRATION);
  const tooLate = () => answer('/invite-onboarding', { code: 'TOKEN_EXPIRED', message: 'x' }, 401);

  describe.each(['/veiculos', '/onboarding'])('%s is reloaded', (url) => {
    it('a Gerenciador goes back to the registration of the invite', async () => {
      await reload(url);
      await noCompanyYet();
      await invitedAs('MANAGER');
      await newToken(1);
      await registration();
      expect(router.url).toBe('/convite/cadastro');
      expect(text()).toContain('Seus dados');
      expect(text()).toContain('Locadora Alfa · Gerenciador');
    });

    it('with the token of half an hour ago: asks for a new one, and the session stays', async () => {
      sessionStorage.setItem(INVITE_ONBOARDING_TOKEN_KEY, inviteToken(0));
      await reload(url);
      await noCompanyYet();
      await invitedAs('MANAGER');
      await newToken(1);
      const load = one('/invite-onboarding');
      expect(load.request.headers.get('Authorization')).toBe(`Bearer ${inviteToken(1)}`);
      load.flush(REGISTRATION);
      await settle();
      expect(text()).toContain('Seus dados');
      expect(sessionStorage.getItem('token')).toBe(SESSION);
    });

    it.each([403, 410])('the invite is refused (%s): the login says why', async (status) => {
      await reload(url);
      await noCompanyYet();
      await invitedAs('MANAGER');
      await refuse(status);
      expect(router.url).toBe('/login?erro=convite');
      expect(dom().querySelector('[data-login-error]')?.textContent).toContain(
        'Este convite não pode mais ser aberto. Peça um novo a quem convidou você.',
      );
      expect(text()).not.toContain('texto do servidor');
      expect(sessionStorage.getItem('token')).toBeNull();
    });

    it.each(['/auth/me', `/auth/select-company/${COMPANY}`])(
      '%s could not be read: the login says so, and the session stays',
      async (path) => {
        await reload(url);
        await noCompanyYet();
        if (path !== '/auth/me') await invitedAs('MANAGER');
        await answer(path, {}, 503);
        expect(router.url).toBe('/login?erro=dados');
        expect(dom().querySelector('[data-login-error]')?.textContent).toContain(
          'Não conseguimos carregar seus dados. Confira sua conexão e entre de novo.',
        );
        expect(sessionStorage.getItem('token')).toBe(SESSION);
      },
    );

    it('the session itself ended: back to the login, with no word about the invite', async () => {
      await reload(url);
      await noCompanyYet();
      await answer('/auth/me', { code: 'TOKEN_EXPIRED' }, 401);
      expect(router.url).toBe('/login');
      expect(sessionStorage.getItem('token')).toBeNull();
    });
  });

  it('/onboarding is reloaded by who was not invited: creates the company', async () => {
    await reload('/onboarding');
    await noCompanyYet();
    await answer('/auth/me', { id: 'u1', systemRole: 'USER', companies: [], memberships: [] });
    expect(router.url).toBe('/onboarding');
  });

  describe('the 30 minutes of the registration are over, with the registration open', () => {
    async function late(token = inviteToken(0)): Promise<void> {
      sessionStorage.setItem(INVITE_ONBOARDING_TOKEN_KEY, token);
      await reload('/convite/cadastro');
      await tooLate();
    }
    async function sendTheData() {
      sessionStorage.setItem(INVITE_ONBOARDING_TOKEN_KEY, inviteToken(0));
      await reload('/convite/cadastro');
      await registration();
      button('Continuar')!.click();
      await settle();
      dom().querySelector<HTMLInputElement>('input#onb-terms')!.click();
      await settle();
      button('Aceitar e continuar')!.click();
      const first = one('/invite-onboarding/manager');
      first.flush({ code: 'TOKEN_EXPIRED' }, { status: 401, statusText: 'x' });
      await settle();
      return first.request.body as unknown;
    }

    it('opens again with a new token, and the session stays', async () => {
      await late();
      await newToken(1);
      expect(slot()).toBe(inviteToken(1));
      await registration();
      expect(text()).toContain('Seus dados');
      expect(sessionStorage.getItem('token')).toBe(SESSION);
    });

    it('while the person was typing: sends the same data again, once', async () => {
      const sent = await sendTheData();
      await newToken(1);
      const second = one('/invite-onboarding/manager');
      expect(second.request.body).toEqual(sent);
      expect(second.request.headers.get('Authorization')).toBe(`Bearer ${inviteToken(1)}`);
      second.flush({ code: 'TOKEN_EXPIRED' }, { status: 401, statusText: 'x' });
      await settle();
      expect(text()).toContain('O tempo para concluir este cadastro acabou.');
      expect(slot()).toBeNull();
    });

    it('the server did not answer: what was typed stays, and the next try asks again', async () => {
      await sendTheData();
      await refuse(503);
      expect(text()).toContain('Não foi possível concluir agora.');
      button('Aceitar e continuar')!.click();
      await answer('/invite-onboarding/manager', { code: 'TOKEN_EXPIRED' }, 401);
      await newToken(1);
      one('/invite-onboarding/manager');
    });

    it.each([
      ['nobody signed in in this tab', null],
      ['another person signed in in this tab', jwt({ sub: 'u2' })],
    ])('%s: says how to go on, and asks for nothing', async (_, session) => {
      if (session) sessionStorage.setItem('token', session);
      else sessionStorage.removeItem('token');
      await late();
      expect(text()).toContain('O tempo para concluir este cadastro acabou.');
      expect(loginLink()).not.toBeNull();
      expect(slot()).toBeNull();
      expect(sessionStorage.getItem('token')).toBe(session);
    });

    it('the invite was cancelled in the meantime: says it, and forgets the old token', async () => {
      await late();
      await refuse(403);
      expect(text()).toContain('Este cadastro não pode mais ser concluído por aqui.');
      expect(slot()).toBeNull();
    });

    it('it was finished somewhere else: says it is done', async () => {
      await late();
      await answer(`/auth/select-company/${COMPANY}`, {
        token: jwt({ sub: 'u1', companyId: COMPANY, role: 'MANAGER' }),
        kind: 'ACCESS',
      });
      await answer('/auth/me', {
        id: 'u1',
        systemRole: 'USER',
        companies: [{ companyId: COMPANY, companyName: 'Locadora Alfa', role: 'MANAGER' }],
      });
      expect(text()).toContain('Seu cadastro já foi concluído');
      expect(slot()).toBeNull();
    });

    describe('it was finished somewhere else by who already owns another company', () => {
      const OWNER = jwt({ sub: 'u1', companyId: 'c-own', role: 'OWNER' });
      const JOINED = jwt({ sub: 'u1', companyId: COMPANY, role: 'MANAGER' });
      const selected = () => ({
        id: sessionStorage.getItem('selectedCompanyId'),
        name: sessionStorage.getItem('selectedCompanyName'),
        role: sessionStorage.getItem('selectedRole'),
      });
      let dropped: (string | null)[];

      beforeEach(async () => {
        sessionStorage.setItem('token', OWNER);
        sessionStorage.setItem('selectedCompanyId', 'c-own');
        sessionStorage.setItem('selectedCompanyName', 'Minha locadora');
        sessionStorage.setItem('selectedRole', 'OWNER');
        dropped = [];
        TestBed.inject(TenantResetRegistry).register(() => dropped.push(selected().id));
        await late();
        await answer(`/auth/select-company/${COMPANY}`, { token: JOINED, kind: 'ACCESS' });
      });

      it('the company on the screen is the one of the token, with nothing of the other', async () => {
        await answer('/auth/me', {
          id: 'u1',
          systemRole: 'USER',
          defaultCompanyId: 'c-own',
          companies: [
            { companyId: 'c-own', companyName: 'Minha locadora', role: 'OWNER' },
            { companyId: COMPANY, companyName: 'Locadora Alfa', role: 'MANAGER' },
          ],
        });
        expect(text()).toContain('Seu cadastro já foi concluído');
        expect(sessionStorage.getItem('token')).toBe(JOINED);
        expect(selected()).toEqual({ id: COMPANY, name: 'Locadora Alfa', role: 'MANAGER' });
        expect(dropped).toHaveLength(1);
      });

      it('the companies could not be read: the session stays in the company it was', async () => {
        await answer('/auth/me', {}, 503);
        expect(sessionStorage.getItem('token')).toBe(OWNER);
        expect(selected()).toEqual({ id: 'c-own', name: 'Minha locadora', role: 'OWNER' });
        expect(dropped).toEqual([]);
      });

      it('the session ended in the meantime: the old one does not come back', async () => {
        await answer('/auth/me', { code: 'TOKEN_EXPIRED' }, 401);
        expect(sessionStorage.getItem('token')).toBeNull();
      });
    });
  });
});
