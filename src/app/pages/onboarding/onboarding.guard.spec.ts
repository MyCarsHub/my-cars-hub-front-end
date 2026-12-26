import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { isObservable } from 'rxjs';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';

import { onboardingGuard, onboardingCompleteGuard } from './onboarding.guard';
import { OnboardingService } from './onboarding.service';
import { environment } from '../../../environments/environment';
import { InviteOnboardingTokenStore } from '../../services/invite-onboarding-token.store';
import { SessionService } from '../../services/session.service';
import { jwt } from '../../services/staff-access.testing';

/**
 * Guards run via TestBed.runInInjectionContext so `inject()` inside the
 * CanActivateFn resolves against the configured providers.
 */
describe('onboardingGuard (PLATFORM_ADMIN bypass)', () => {
  let session: { isOnboardingCompleted: ReturnType<typeof vi.fn>; isPlatformAdmin: ReturnType<typeof vi.fn> };
  let onboarding: { isCompleted: ReturnType<typeof vi.fn>; loadState: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    session = {
      isPlatformAdmin: vi.fn().mockReturnValue(false),
      isOnboardingCompleted: vi.fn().mockReturnValue(false),
    };
    onboarding = {
      isCompleted: vi.fn().mockReturnValue(false),
      loadState: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionService, useValue: session },
        { provide: OnboardingService, useValue: onboarding },
      ],
    });
  });

  function run(guard: typeof onboardingGuard) {
    return TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  }

  it('returns true for PLATFORM_ADMIN without touching loadState', () => {
    session.isPlatformAdmin.mockReturnValue(true);
    const result = run(onboardingGuard);
    expect(result).toBe(true);
    expect(onboarding.loadState).not.toHaveBeenCalled();
  });

  /*
   * THIS ASSERTION CHANGED SIDES on 2026-09-25 (FIX-0579). It used to assert
   * '/dashboard', and it named that destination in its own title.
   *
   * Why the destination moved: /dashboard acquired roleGuard(['OWNER','MANAGER']).
   * A PLATFORM_ADMIN has no company role, so sending him there landed him on a
   * route that refuses him and forwards to /admin anyway. It terminated in two
   * hops, so it was never a loop - but the first hop was a refusal, which
   * app.routes.redirect-termination.spec.ts asserts against. One hop now.
   *
   * The other two assertions are untouched: it still returns a UrlTree, and it
   * still must not touch loadState.
   */
  it('onboardingCompleteGuard redirects PLATFORM_ADMIN to /admin', () => {
    session.isPlatformAdmin.mockReturnValue(true);
    const router = TestBed.inject(Router);
    const result = run(onboardingCompleteGuard);
    expect(result).toBeInstanceOf(UrlTree);
    expect(router.serializeUrl(result as UrlTree)).toBe('/admin');
    expect(onboarding.loadState).not.toHaveBeenCalled();
  });
});

/** FIX-1096: a hard reload in the middle of the registration of an invite goes back to THAT registration. */
describe('onboardingGuard with an invite to finish', () => {
  const API = environment.apiUrl;
  const invite = (role: string, companyId = `c-${role}`) => ({
    companyId,
    companyName: 'Locadora Exemplo',
    role,
    roleLabel: role,
    status: 'ONBOARDING',
    lastSelectedAt: null,
    needsOnboarding: true,
  });
  const me = (memberships: unknown[], companies: unknown[] = []) => ({
    id: 'u1',
    systemRole: 'USER',
    hasCompletedOnboarding: companies.length > 0,
    companies,
    memberships,
  });
  const userToken = jwt({ sub: 'u1' });
  let http: HttpTestingController;
  let answer: unknown;

  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem('token', userToken);
    sessionStorage.setItem('onboardingCompleted', 'false');
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    answer = undefined;
  });
  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  function open(): void {
    const result = TestBed.runInInjectionContext(() =>
      onboardingGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
    if (isObservable(result)) result.subscribe((value) => (answer = value));
    else answer = result;
  }
  const went = () => (answer instanceof UrlTree ? answer.toString() : answer);
  const noCompanyYet = () =>
    http.expectOne(`${API}/onboarding`).flush({}, { status: 404, statusText: 'Not Found' });

  it('nothing open in this tab: opens the invite again, by the same rule as the login', () => {
    open();
    noCompanyYet();
    http.expectOne(`${API}/auth/me`).flush(me([invite('DRIVER'), invite('STAFF')]));
    http
      .expectOne(`${API}/auth/select-company/c-STAFF`)
      .flush({ token: 'invite', kind: 'INVITE_ONBOARDING', next: 'MANAGER_ONBOARDING' });
    expect(went()).toBe('/convite/cadastro');
    expect(TestBed.inject(InviteOnboardingTokenStore).get()).toBe('invite');
    expect(sessionStorage.getItem('token')).toBe(userToken);
  });

  it('finished in another tab meanwhile: enters the company, with its list', () => {
    open();
    noCompanyYet();
    http.expectOne(`${API}/auth/me`).flush(me([invite('STAFF')]));
    const token = jwt({ sub: 'u1', role: 'STAFF', companyId: 'c-STAFF' });
    http.expectOne(`${API}/auth/select-company/c-STAFF`).flush({ token, kind: 'ACCESS' });
    const company = { companyId: 'c-STAFF', companyName: 'Locadora Exemplo', role: 'STAFF' };
    http.expectOne(`${API}/auth/me`).flush(me([], [company]));
    expect(went()).toBe(true);
    expect(JSON.parse(sessionStorage.getItem('userCompanies')!)).toEqual([company]);
    expect(sessionStorage.getItem('selectedCompanyId')).toBe('c-STAFF');
  });

  it('nobody invited: creates the company, as before', () => {
    open();
    noCompanyYet();
    http.expectOne(`${API}/auth/me`).flush(me([]));
    expect(went()).toBe('/onboarding');
  });

  it.each([500, 503, 0])('the invites could not be read (%s): the login says so', (status) => {
    open();
    noCompanyYet();
    const request = http.expectOne(`${API}/auth/me`);
    if (status) request.flush({}, { status, statusText: 'x' });
    else request.error(new ProgressEvent('offline'));
    expect(went()).toBe('/login?erro=dados');
  });

  it.each([
    [403, 'convite'],
    [410, 'convite'],
    [503, 'dados'],
  ])('the invite could not be opened (%s): the login says why', (status, reason) => {
    open();
    noCompanyYet();
    http.expectOne(`${API}/auth/me`).flush(me([invite('MANAGER')]));
    http.expectOne(`${API}/auth/select-company/c-MANAGER`).flush({}, { status, statusText: 'x' });
    expect(went()).toBe(`/login?erro=${reason}`);
  });
});
