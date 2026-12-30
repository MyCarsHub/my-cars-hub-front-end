import { Component } from '@angular/core';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../environments/environment';
import { LayoutStore } from '../components/core/layouts/layout.store';
import { PENDING_INVITE_TOKEN_KEY } from '../pages/invites/invite-session';
import { MembershipEnded } from '../pages/membership-ended/membership-ended';
import { authGuard } from './auth-guard';
import { authInterceptor } from './auth.interceptor';
import { BillingAccessService } from './billing-access.service';
import { errorInterceptor } from './error.interceptor';
import { IMPERSONATION_STATE_KEY } from './impersonation.context';
import { InviteFlowService } from './invite-flow.service';
import { INVITE_ONBOARDING_TOKEN_KEY } from './invite-onboarding-token.store';
import { MembershipEndedService, membershipEndedGuard } from './membership-ended.service';
import { NotificationFeedService } from './notification-feed.service';
import { NotificationService } from './notification.service';
import { SessionService } from './session.service';
import { jwt } from './staff-access.testing';
import { TenantResetRegistry } from './tenant-reset.registry';

@Component({ template: '' })
class Blank {}

const API = environment.apiUrl;
const PAGE = '/acesso-encerrado';
const REFUSED = {
  code: 'COMPANY_MEMBERSHIP_NOT_ACTIVE',
  message: 'Seu vínculo com esta empresa não está ativo.',
};
const FORBIDDEN = { status: 403, statusText: 'Forbidden' };
const UNSURE =
  'Não conseguimos confirmar o seu acesso a Locadora Antiga. Tente de novo em instantes.';

const token = (companyId: string, role = 'MANAGER', sub = 'u1') => jwt({ sub, role, companyId });
const stored = (id: string, name: string, role = 'MANAGER') => ({
  companyId: id,
  companyName: name,
  role,
});
const membership = (id: string, name: string, status = 'ACTIVE', role = 'MANAGER') => ({
  ...stored(id, name, role),
  roleLabel: 'Gerenciador',
  status,
  lastSelectedAt: null,
  needsOnboarding: false,
});
const OLD = stored('c1', 'Locadora Antiga');
const NEW = stored('c2', 'Locadora Nova');

describe('the company took the person out (COMPANY_MEMBERSHIP_NOT_ACTIVE)', () => {
  let http: HttpTestingController;
  let router: Router;
  let billing: BillingAccessService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'acesso-encerrado', canActivate: [membershipEndedGuard], component: MembershipEnded },
          { path: 'veiculos', canActivate: [authGuard], component: Blank },
          { path: '**', component: Blank },
        ]),
        provideHttpClient(withInterceptors([authInterceptor, errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(NotificationFeedService).stopPolling();
    sessionStorage.clear();
  });

  function enter(companies = [OLD, NEW], role = 'MANAGER'): void {
    sessionStorage.setItem('token', token('c1', role));
    sessionStorage.setItem('id', 'u1');
    sessionStorage.setItem('onboardingCompleted', 'true');
    sessionStorage.setItem('selectedCompanyId', 'c1');
    sessionStorage.setItem('selectedCompanyName', 'Locadora Antiga');
    sessionStorage.setItem('selectedRole', role);
    sessionStorage.setItem('userCompanies', JSON.stringify(companies));
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    billing = TestBed.inject(BillingAccessService);
  }

  const request = (path: string): TestRequest => http.expectOne((r) => r.url === API + path);
  const noRequest = (path: string): void => http.expectNone((r) => r.url === API + path);
  const memberships = (): TestRequest => request('/auth/memberships');
  const noMemberships = (): void => noRequest('/auth/memberships');
  const notices = () =>
    TestBed.inject(NotificationService)
      .notifications()
      .map(({ message }) => message);
  const ended = () => TestBed.inject(MembershipEndedService).ended();

  /** Asks and gives back the request still on its way. */
  function ask(path = '/vehicles'): TestRequest {
    TestBed.inject(HttpClient)
      .get(API + path)
      .subscribe({ error: () => undefined });
    return request(path);
  }

  /** One page: the plan and three lists, refused together. */
  function openPage(body: object = REFUSED): void {
    billing.load().subscribe();
    const asked = ['/vehicles', '/rentals', '/drivers'].map((path) => ask(path));
    request('/billing/access-status').flush(body, FORBIDDEN);
    for (const one of asked) one.flush(body, FORBIDDEN);
  }

  it('moves to another active company, without paywall, and says it once', async () => {
    enter();
    openPage();
    expect(billing.isBlocked()).toBe(false);
    expect(notices()).toEqual([]);

    memberships().flush({ memberships: [membership('c2', 'Locadora Nova')], defaultCompanyId: 'c2' });
    request('/auth/select-company/c2').flush({ token: token('c2'), kind: 'ACCESS' });

    expect(sessionStorage.getItem('token')).toBe(token('c2'));
    expect(sessionStorage.getItem('selectedCompanyId')).toBe('c2');
    expect(notices()).toEqual([
      'Você não tem mais acesso a Locadora Antiga. Agora você está em Locadora Nova.',
    ]);
    const layout = TestBed.inject(LayoutStore);
    expect(layout.selectedTenant().name).toBe('Locadora Nova');
    expect(layout.switcherEntries().map(({ id }) => id)).toEqual(['c2']);
    expect(layout.tenants().map(({ id }) => id)).toEqual(['c2']);
    // The page of the company that was left is gone until the home of the new one opens.
    expect(layout.pageKeys()).toEqual([]);
    await vi.waitFor(() => expect(router.url).toBe('/dashboard'));
    expect(layout.pageKeys()).toHaveLength(1);
  });

  it('moving takes the rental draft of the company that was left, and only that one', async () => {
    enter();
    sessionStorage.setItem('rentalCreateDraft:u1:c1', '{"v":1}');
    sessionStorage.setItem('rentalCreateDraft:u1:c2', '{"v":1}');
    ask().flush(REFUSED, FORBIDDEN);
    memberships().flush({ memberships: [membership('c2', 'Locadora Nova')] });
    request('/auth/select-company/c2').flush({ token: token('c2'), kind: 'ACCESS' });
    expect(sessionStorage.getItem('rentalCreateDraft:u1:c1')).toBeNull();
    expect(sessionStorage.getItem('rentalCreateDraft:u1:c2')).not.toBeNull();
    // The switch goes on by itself: ending here would destroy the router under it.
    await vi.waitFor(() => expect(router.url).toBe('/dashboard'));
  });

  it('with no other company: a calm page that says it, and the way out', async () => {
    enter([OLD]);
    const harness = await RouterTestingHarness.create('/veiculos');
    openPage();
    memberships().flush({ memberships: [], defaultCompanyId: null });
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    const title = page.querySelector('h1')!;
    expect(title.textContent).toContain('Você não tem mais acesso a Locadora Antiga');
    await vi.waitFor(() => expect(document.activeElement).toBe(title));
    expect(notices()).toEqual([]);
    expect(billing.isBlocked()).toBe(false);

    const leave = page.querySelector<HTMLButtonElement>('[data-membership-leave]')!;
    expect(leave.textContent).toContain('Sair');
    leave.click();
    await vi.waitFor(() => expect(router.url).toBe('/login'));
    expect(ended()).toBeNull();
  });

  it('stopping ends the session: nothing stays stored, in memory or asking on its own', async () => {
    enter();
    sessionStorage.setItem('rentalCreateDraft:u1:c1', '{"v":1}');
    const cleared = vi.fn();
    TestBed.inject(TenantResetRegistry).register(cleared);
    const bell = TestBed.inject(NotificationFeedService);
    bell.startPolling();
    expect(bell['pollHandle']).not.toBeNull();

    ask().flush(REFUSED, FORBIDDEN);
    memberships().flush(REFUSED, FORBIDDEN);

    expect(sessionStorage.length).toBe(0);
    expect(cleared).toHaveBeenCalled();
    expect(bell['pollHandle']).toBeNull();
    expect(ended()).toEqual({ company: 'Locadora Antiga', hasOthers: true });
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
  });

  it('Back from the page asks for a login, not the old company', async () => {
    enter([OLD]);
    await router.navigateByUrl('/veiculos');
    ask().flush(REFUSED, FORBIDDEN);
    memberships().flush({ memberships: [] });
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
    await router.navigateByUrl('/veiculos');
    expect(router.url).toContain('/login');
  });

  it('who signs in later in the same tab never sees the notice of the person before', async () => {
    enter([OLD]);
    ask().flush(REFUSED, FORBIDDEN);
    memberships().flush({ memberships: [] });
    await vi.waitFor(() => expect(router.url).toBe(PAGE));

    await router.navigateByUrl('/login');
    sessionStorage.setItem('token', token('c9', 'OWNER', 'u2'));
    await router.navigateByUrl(PAGE);
    expect(router.url).toBe('/dashboard');
    // Their own refusal is asked about, not answered with the page of somebody else.
    ask().flush(REFUSED, FORBIDDEN);
    memberships();
    expect(router.url).toBe('/dashboard');
  });

  it('the server refuses the old token there too: the page asks for a new login', async () => {
    enter();
    const harness = await RouterTestingHarness.create('/veiculos');
    openPage();
    memberships().flush(REFUSED, FORBIDDEN);
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('entre de novo');
    expect(harness.routeNativeElement?.textContent).toContain('Entrar de novo');
    noMemberships();
    expect(notices()).toEqual([]);
  });

  it('a company that is still in registration is not a place to go', async () => {
    enter([OLD]);
    openPage();
    memberships().flush({ memberships: [membership('c2', 'Locadora Nova', 'ONBOARDING')] });
    noRequest('/auth/select-company/c2');
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
  });

  it('a driver with no other company gets the same page', async () => {
    enter([stored('c1', 'Locadora Antiga', 'DRIVER')], 'DRIVER');
    ask('/driver-area/home').flush(REFUSED, FORBIDDEN);
    memberships().flush(REFUSED, FORBIDDEN);
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
    expect(ended()).toEqual({ company: 'Locadora Antiga', hasOthers: false });
  });

  it('a vehicle owner moves to the other company where they are an owner too', async () => {
    enter([stored('c1', 'Locadora Antiga', 'VEHICLE_OWNER')], 'VEHICLE_OWNER');
    ask('/owner-area/home').flush(REFUSED, FORBIDDEN);
    memberships().flush({
      memberships: [membership('c2', 'Locadora Nova', 'ACTIVE', 'VEHICLE_OWNER')],
    });
    request('/auth/select-company/c2').flush({
      token: token('c2', 'VEHICLE_OWNER'),
      kind: 'ACCESS',
    });
    await vi.waitFor(() => expect(router.url).toBe('/proprietario'));
    expect(sessionStorage.getItem('selectedRole')).toBe('VEHICLE_OWNER');
    expect(notices()).toHaveLength(1);
  });

  describe('only a 403 with this code proves it', () => {
    it.each([
      [401, {}],
      [403, { code: 'STAFF_SCOPE_FORBIDDEN' }],
      [404, {}],
      [429, {}],
      [500, REFUSED],
      [503, {}],
    ])('%i from the list of companies: one plain notice, and the session stays', (status, body) => {
      enter();
      openPage();
      memberships().flush(body, { status, statusText: 'x' });
      expect(ended()).toBeNull();
      expect(sessionStorage.getItem('token')).toBe(token('c1'));
      expect(notices()).toEqual([UNSURE]);

      // The next refusal asks again, and the notice is not repeated.
      ask().flush(REFUSED, FORBIDDEN);
      memberships().flush(body, { status, statusText: 'x' });
      expect(notices()).toEqual([UNSURE]);
    });

    it('the list of companies never answers: the same notice', () => {
      vi.useFakeTimers();
      try {
        enter();
        ask().flush(REFUSED, FORBIDDEN);
        memberships();
        vi.advanceTimersByTime(15_001);
        expect(notices()).toEqual([UNSURE]);
        expect(ended()).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('a refusal that is not about the session of now is ignored', () => {
    it.each([
      ['another company', token('c2')],
      ['another person', token('c1', 'MANAGER', 'u2')],
    ])('%s', (_, now) => {
      enter();
      const late = ask();
      sessionStorage.setItem('token', now);
      late.flush(REFUSED, FORBIDDEN);
      noMemberships();
      expect(sessionStorage.getItem('token')).toBe(now);
    });

    it('the same person, signed out and in again', () => {
      enter();
      const late = ask();
      TestBed.inject(SessionService).clear();
      sessionStorage.setItem('token', token('c1'));
      late.flush(REFUSED, FORBIDDEN);
      noMemberships();
    });

    it('a token renewed on the way is still the same session', () => {
      enter();
      const asked = ask();
      sessionStorage.setItem(
        'token',
        jwt({ sub: 'u1', role: 'MANAGER', companyId: 'c1', exp: 4_000_000_000 }),
      );
      asked.flush(REFUSED, FORBIDDEN);
      memberships();
    });
  });

  it('the server still lists the company as active: nothing changes', () => {
    enter();
    openPage();
    memberships().flush({ memberships: [membership('c1', 'Locadora Antiga')] });
    expect(ended()).toBeNull();
    expect(notices()).toEqual([]);
    expect(sessionStorage.getItem('selectedCompanyId')).toBe('c1');
  });

  it('signed out while it asks: the answer changes nothing', () => {
    enter();
    openPage();
    TestBed.inject(SessionService).clear();
    memberships().flush(REFUSED, FORBIDDEN);
    expect(ended()).toBeNull();
    expect(notices()).toEqual([]);
  });

  it('opened by hand, the page sends the person home', async () => {
    enter();
    await router.navigateByUrl(PAGE);
    expect(router.url).toBe('/dashboard');
  });

  describe('on an invite page', () => {
    const kept = () => [
      sessionStorage.getItem('token'),
      sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY),
      sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY),
    ];

    it.each(['/convite', '/convite/codigo', '/convite/cadastro'])(
      '%s stays: only the dead session goes, the invite is kept',
      async (url) => {
        enter();
        sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');
        sessionStorage.setItem(INVITE_ONBOARDING_TOKEN_KEY, 'onb-1');
        await router.navigateByUrl(url);
        ask().flush(REFUSED, FORBIDDEN);
        noMemberships();
        expect(kept()).toEqual([null, 'tok-123', 'onb-1']);
        expect(sessionStorage.getItem('selectedCompanyId')).toBeNull();
        await new Promise((done) => setTimeout(done));
        expect(router.url).toBe(url);
        expect(notices()).toEqual([]);
      },
    );

    it('opened while the server was being asked: the person is not pulled off it', async () => {
      enter();
      ask().flush(REFUSED, FORBIDDEN);
      sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');
      await router.navigateByUrl('/convite');
      memberships().flush({ memberships: [membership('c2', 'Locadora Nova')] });
      noRequest('/auth/select-company/c2');
      expect(kept()).toEqual([null, 'tok-123', null]);
      expect(router.url).toBe('/convite');
    });

    it('/convites, inside the app, is not an invite page', async () => {
      enter();
      await router.navigateByUrl('/convites');
      ask().flush(REFUSED, FORBIDDEN);
      memberships();
    });

    it('accepting with the dead session asks for a new login and keeps the invite', () => {
      enter();
      sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');
      const refused = vi.fn();
      TestBed.inject(InviteFlowService).acceptAsMember('tok-123').subscribe({ error: refused });
      request('/invites/accept-as-member').flush(REFUSED, FORBIDDEN);
      expect(refused.mock.calls[0][0].error.code).toBe('INVITE_GOOGLE_ACCOUNT_REQUIRED');
      expect(kept()).toEqual([null, 'tok-123', null]);
    });

    it('any other refusal of the accept reaches the page as it came, with the session', () => {
      enter();
      const refused = vi.fn();
      TestBed.inject(InviteFlowService).acceptAsMember('tok-123').subscribe({ error: refused });
      request('/invites/accept-as-member').flush({ code: 'INVITE_EMAIL_MISMATCH' }, FORBIDDEN);
      expect(refused.mock.calls[0][0].error.code).toBe('INVITE_EMAIL_MISMATCH');
      expect(sessionStorage.getItem('token')).toBe(token('c1'));
    });
  });

  it.each([
    ['without a code', {}],
    ['STAFF_SCOPE_FORBIDDEN', { code: 'STAFF_SCOPE_FORBIDDEN' }],
    ['another code', { code: 'SUBSCRIPTION_REQUIRED' }],
  ])('any other 403 (%s) still closes the plan and moves nobody', (_, body) => {
    enter();
    openPage(body);
    expect(billing.isBlocked()).toBe(true);
    expect(notices().length).toBeGreaterThan(0);
    noMemberships();
  });

  it('a company without a plan is still blocked', () => {
    enter();
    billing.load().subscribe();
    request('/billing/access-status').flush({
      status: 'BLOCKED',
      blocked: true,
      reason: 'TRIAL_EXPIRED',
    });
    expect(billing.isBlocked()).toBe(true);
  });

  it('a support session is not the person: it moves nobody', () => {
    enter();
    const asked = ask();
    sessionStorage.setItem(IMPERSONATION_STATE_KEY, '{}');
    asked.flush(REFUSED, FORBIDDEN);
    noMemberships();
  });
});
