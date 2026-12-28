import { Component } from '@angular/core';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../environments/environment';
import { LayoutStore } from '../components/core/layouts/layout.store';
import { MembershipEnded } from '../pages/membership-ended/membership-ended';
import { BillingAccessService } from './billing-access.service';
import { errorInterceptor } from './error.interceptor';
import { IMPERSONATION_STATE_KEY } from './impersonation.context';
import { MembershipEndedService, membershipEndedGuard } from './membership-ended.service';
import { NotificationService } from './notification.service';
import { SessionService } from './session.service';
import { jwt } from './staff-access.testing';

@Component({ template: '' })
class Blank {}

const API = environment.apiUrl;
const MEMBERSHIPS = `${API}/auth/memberships`;
const BILLING = `${API}/billing/access-status`;
const PAGE = '/acesso-encerrado';
const REFUSED = {
  code: 'COMPANY_MEMBERSHIP_NOT_ACTIVE',
  message: 'Seu vínculo com esta empresa não está ativo.',
};
const FORBIDDEN = { status: 403, statusText: 'Forbidden' };

const token = (companyId: string, role = 'MANAGER') => jwt({ sub: 'u1', role, companyId });
const stored = (id: string, name: string, role = 'MANAGER') => ({
  companyId: id,
  companyName: name,
  role,
});
const membership = (id: string, name: string, status = 'ACTIVE') => ({
  ...stored(id, name),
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
          { path: '**', component: Blank },
        ]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
  });

  afterEach(() => sessionStorage.clear());

  function enter(companies = [OLD, NEW]): void {
    sessionStorage.setItem('token', token('c1'));
    sessionStorage.setItem('onboardingCompleted', 'true');
    sessionStorage.setItem('selectedCompanyId', 'c1');
    sessionStorage.setItem('selectedCompanyName', 'Locadora Antiga');
    sessionStorage.setItem('selectedRole', 'MANAGER');
    sessionStorage.setItem('userCompanies', JSON.stringify(companies));
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    billing = TestBed.inject(BillingAccessService);
  }

  const notices = () =>
    TestBed.inject(NotificationService)
      .notifications()
      .map(({ message }) => message);

  /** One page: the plan and three lists, refused together. */
  function openPage(body: object = REFUSED): void {
    const paths = ['/vehicles', '/rentals', '/drivers'];
    billing.load().subscribe();
    for (const path of paths)
      TestBed.inject(HttpClient)
        .get(API + path)
        .subscribe({ error: () => undefined });
    http.expectOne(BILLING).flush(body, FORBIDDEN);
    for (const path of paths) http.expectOne(API + path).flush(body, FORBIDDEN);
  }

  it('moves to another active company, without paywall, and says it once', async () => {
    enter();
    openPage();
    expect(billing.isBlocked()).toBe(false);
    expect(notices()).toEqual([]);

    http
      .expectOne(MEMBERSHIPS)
      .flush({ memberships: [membership('c2', 'Locadora Nova')], defaultCompanyId: 'c2' });
    http.expectOne(`${API}/auth/select-company/c2`).flush({ token: token('c2'), kind: 'ACCESS' });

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

  it('with no other company: a calm page that says it, and the way out', async () => {
    enter([OLD]);
    const harness = await RouterTestingHarness.create('/veiculos');
    openPage();
    http.expectOne(MEMBERSHIPS).flush({ memberships: [], defaultCompanyId: null });
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    expect(page.querySelector('h1')?.textContent).toContain(
      'Você não tem mais acesso a Locadora Antiga',
    );
    expect(notices()).toEqual([]);
    expect(billing.isBlocked()).toBe(false);

    const leave = page.querySelector<HTMLButtonElement>('[data-membership-leave]')!;
    expect(leave.textContent).toContain('Sair');
    leave.click();
    await vi.waitFor(() => expect(router.url).toBe('/login'));
    expect(sessionStorage.getItem('token')).toBeNull();
    expect(TestBed.inject(MembershipEndedService).ended()).toBeNull();
  });

  it('a refusal after that goes back to the page and asks the server nothing more', async () => {
    enter([OLD]);
    openPage();
    http.expectOne(MEMBERSHIPS).flush({ memberships: [] });
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
    await router.navigateByUrl('/veiculos');
    TestBed.inject(HttpClient)
      .get(`${API}/vehicles`)
      .subscribe({ error: () => undefined });
    http.expectOne(`${API}/vehicles`).flush(REFUSED, FORBIDDEN);
    http.expectNone(MEMBERSHIPS);
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
    expect(notices()).toEqual([]);
  });

  it('the server refuses the old token there too: the page asks for a new login', async () => {
    enter();
    const harness = await RouterTestingHarness.create('/veiculos');
    openPage();
    http.expectOne(MEMBERSHIPS).flush(REFUSED, FORBIDDEN);
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('entre de novo');
    expect(harness.routeNativeElement?.textContent).toContain('Entrar de novo');
    http.expectNone(MEMBERSHIPS);
    expect(notices()).toEqual([]);
  });

  it('a company that is still in registration is not a place to go', async () => {
    enter([OLD]);
    openPage();
    http
      .expectOne(MEMBERSHIPS)
      .flush({ memberships: [membership('c2', 'Locadora Nova', 'ONBOARDING')] });
    http.expectNone(`${API}/auth/select-company/c2`);
    await vi.waitFor(() => expect(router.url).toBe(PAGE));
  });

  it('the server did not answer: nothing is claimed, and the next refusal tries again', () => {
    enter();
    openPage();
    http.expectOne(MEMBERSHIPS).flush(null, { status: 503, statusText: 'Unavailable' });
    expect(TestBed.inject(MembershipEndedService).ended()).toBeNull();
    expect(notices()).toEqual([]);
    billing.invalidate();
    openPage();
    http.expectOne(MEMBERSHIPS);
  });

  it('a late refusal of the company already left does not take the new one down', () => {
    enter();
    openPage();
    http.expectOne(MEMBERSHIPS).flush({ memberships: [membership('c1', 'Locadora Antiga')] });
    expect(TestBed.inject(MembershipEndedService).ended()).toBeNull();
    expect(notices()).toEqual([]);
    expect(sessionStorage.getItem('selectedCompanyId')).toBe('c1');
  });

  it('signed out while it asks: the answer changes nothing', () => {
    enter();
    openPage();
    TestBed.inject(SessionService).clear();
    http.expectOne(MEMBERSHIPS).flush(REFUSED, FORBIDDEN);
    expect(TestBed.inject(MembershipEndedService).ended()).toBeNull();
  });

  it('opened by hand, the page sends the person home', async () => {
    enter();
    await router.navigateByUrl(PAGE);
    expect(router.url).toBe('/dashboard');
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
    http.expectNone(MEMBERSHIPS);
  });

  it('a company without a plan is still blocked', () => {
    enter();
    billing.load().subscribe();
    http.expectOne(BILLING).flush({ status: 'BLOCKED', blocked: true, reason: 'TRIAL_EXPIRED' });
    expect(billing.isBlocked()).toBe(true);
  });

  it('a support session is not the person: it moves nobody', () => {
    enter();
    sessionStorage.setItem(IMPERSONATION_STATE_KEY, '{}');
    TestBed.inject(MembershipEndedService).handle();
    http.expectNone(MEMBERSHIPS);
  });
});
