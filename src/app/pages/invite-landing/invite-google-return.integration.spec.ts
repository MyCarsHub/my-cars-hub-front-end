import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NavigationCancel, Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../../app.routes';
import { authInterceptor } from '../../services/auth.interceptor';
import { errorInterceptor } from '../../services/error.interceptor';
import { impersonationInterceptor } from '../../services/impersonation.interceptor';
import { INVITE_ONBOARDING_TOKEN_KEY } from '../../services/invite-onboarding-token.store';
import { LoginService } from '../../services/loginService';
import { environment } from '../../../environments/environment';
import { PENDING_INVITE_TOKEN_KEY } from '../invites/invite-session';

// The worker is reused: a lazy import still open at the end breaks that file for the next specs.
afterAll(() => vi.dynamicImportSettled());

const API = environment.apiUrl;

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
}

interface Reply {
  status?: number;
  body: object;
}

interface Trip {
  url: string;
  calls: string[];
  text: string;
  root: HTMLElement;
}

const BLOCKED: Reply = {
  body: { status: 'BLOCKED', blocked: true, reason: 'TRIAL_EXPIRED' },
};

/**
 * The whole return trip of an EXISTING account, on the REAL route table and the REAL guards:
 *
 *   /oauth-success?code= -> oauth-exchange -> /convite (resume flag) -> validate ->
 *   accept-as-member -> sign in -> /dashboard (authGuard, onboarding, billing and role guards).
 *
 * Only the network is faked. This is the arrangement that exposes what the unit spec of the
 * page cannot: that spec routes to an empty `/dashboard`, so a guard that never lets the
 * invitee through was invisible to it.
 */
// 20 s: this suite drives the REAL route table and lazy-loads page chunks; the first case
// of a cold worker passed the 5 s default under full-suite load.
describe('Google return trip of an invite, through the real guards', { timeout: 20_000 }, () => {
  let redirects = 0;

  beforeEach(() => {
    sessionStorage.clear();
    redirects = 0;
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  function configure(interceptors: Parameters<typeof withInterceptors>[0]): void {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideNoopAnimations(),
        provideHttpClient(withInterceptors(interceptors)),
        provideHttpClientTesting(),
      ],
    });
  }

  /**
   * Answers every request from `table` (longest-prefix wins by order) until the page settles.
   *
   * "Settled" is a condition, not a time budget: no navigation in flight and no request
   * waiting, for `QUIET_TICKS` ticks in a row. The real route table lazy-loads page chunks,
   * and under full-suite load a fixed 800 ms ran out mid-trip (the first case of a cold
   * worker ended on /convite). `SETTLE_DEADLINE_MS` only stops a trip that never settles.
   */
  const TICK_MS = 20;
  const QUIET_TICKS = 5;
  const SETTLE_DEADLINE_MS = 15_000;

  async function drive(start: string, table: Record<string, Reply>): Promise<Trip> {
    const router = TestBed.inject(Router);
    const backend = TestBed.inject(HttpTestingController);
    const calls: string[] = [];

    router.events.subscribe((event) => {
      if (event instanceof NavigationCancel) {
        redirects += 1;
        // A guard pair that bounces forever never yields to the browser, so the spec ends the
        // loop itself instead of hanging the runner; `redirects` is what the assertions read.
        if (redirects === 25) sessionStorage.clear();
      }
    });

    const harness = await RouterTestingHarness.create();
    void harness.navigateByUrl(start);

    const deadline = Date.now() + SETTLE_DEADLINE_MS;
    let quiet = 0;
    while (quiet < QUIET_TICKS && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, TICK_MS));
      const pending = backend.match(() => true);
      for (const req of pending) {
        const path = req.request.url.replace(API, '').split('?')[0];
        calls.push(`${req.request.method} ${path}`);
        const reply = Object.entries(table).find(([prefix]) => path.startsWith(prefix))?.[1];
        if (!reply) {
          req.flush({}, { status: 404, statusText: 'Not Found' });
        } else if (reply.status && reply.status >= 400) {
          req.flush(reply.body, { status: reply.status, statusText: 'Error' });
        } else {
          req.flush(reply.body);
        }
      }
      quiet = pending.length === 0 && router.currentNavigation() === null ? quiet + 1 : 0;
    }

    harness.detectChanges();
    const root = harness.fixture.nativeElement as HTMLElement;
    return { url: router.url, calls, text: (root.textContent ?? '').replace(/\s+/g, ' '), root };
  }

  function returnTrip(
    role: 'MANAGER' | 'DRIVER' | 'VEHICLE_OWNER',
    overrides: Record<string, Reply> = {},
  ): Promise<Trip> {
    sessionStorage.setItem(PENDING_INVITE_TOKEN_KEY, 'tok-123');
    configure([impersonationInterceptor, authInterceptor, errorInterceptor]);

    const companyToken = jwt({ companyId: 'co-9', role, exp: 4_000_000_000, sub: 'u1' });
    return drive('/oauth-success?code=abc', {
      '/auth/oauth-exchange': { body: { token: jwt({ sub: 'u1', exp: 4_000_000_000 }) } },
      '/invites/validate': {
        body: { state: 'PENDING', companyName: 'Alfa', roleLabel: 'X', accountKind: 'EXISTING' },
      },
      '/invites/accept-as-member': {
        body: {
          accessToken: companyToken,
          role,
          roleLabel: 'X',
          companyName: 'Alfa',
          next: 'COMPANY_HOME',
        },
      },
      '/billing/access-status': { body: { status: 'TRIAL_ACTIVE', blocked: false, reason: null } },
      '/vehicles': { body: { total: 1, items: [] } },
      '/auth/memberships': { body: { memberships: [], pendingInvites: [], defaultCompanyId: null } },
      // A casa do motorista e o painel proprio dele: responde o que ele pede ao abrir.
      '/driver/dashboard': {
        body: {
          from: '2026-10-01',
          to: '2026-10-31',
          totals: { incomeCents: 0, expenseCents: 0, netCents: 0, entryCount: 0 },
          previousPeriod: { incomeCents: 0, expenseCents: 0, netCents: 0, entryCount: 0 },
          incomeByCategory: [],
          expenseByCategory: [],
          granularity: 'DAY',
          series: [],
          activeRental: null,
        },
      },
      '/driver/ledger': { body: { content: [], page: 0, size: 5, total: 0 } },
      // What the home of the vehicle owner reads when it opens.
      '/owner-area/me': { body: { companyName: 'Alfa', ownerName: 'Antônio Souza' } },
      '/owner-area/vehicles': { body: [] },
      '/owner-area/fines': { body: [] },
      '/owner-area/payouts': {
        body: { month: '2026-12', status: 'PENDING', totalCents: 0, paidAt: null, cars: [] },
      },
      ...overrides,
    });
  }

  it('a MANAGER lands on the dashboard of the company they were just added to', async () => {
    const result = await returnTrip('MANAGER');

    expect(result.url).toBe('/dashboard');
    expect(result.calls).toContain('POST /invites/accept-as-member');
    expect(redirects).toBeLessThanOrEqual(1);
  });

  it('a MANAGER of a company whose subscription lapsed is NOT bounced between /dashboard and /billing', async () => {
    const result = await returnTrip('MANAGER', { '/billing/access-status': BLOCKED });

    // The defect: /billing is OWNER-only, so the billing guard and the role guard sent a
    // non-owner back and forth without end and the "Entrando na empresa" spinner never left.
    expect(redirects).toBeLessThan(3);
    expect(result.url).toBe('/dashboard');
    expect(sessionStorage.getItem('token')).not.toBeNull();
  });

  it('a DRIVER of a company whose subscription lapsed lands on their own home, not in a loop', async () => {
    const result = await returnTrip('DRIVER', { '/billing/access-status': BLOCKED });

    expect(redirects).toBeLessThan(3);
    // A casa do motorista e o painel PROPRIO dele (era `/alugueis`).
    expect(result.url).toBe('/meu-painel');
    expect(sessionStorage.getItem('token')).not.toBeNull();
  });

  it('the OWNER of a lapsed company is still sent to /billing (the paywall is kept for them)', async () => {
    configure([authInterceptor, errorInterceptor]);
    sessionStorage.setItem('token', jwt({ companyId: 'co-1', role: 'OWNER', exp: 4_000_000_000 }));
    sessionStorage.setItem('onboardingCompleted', 'true');

    const result = await drive('/dashboard', { '/billing/access-status': BLOCKED });

    expect(result.url).toContain('/billing');
  });

  it('a DRIVER whose registration is pending gets an onboarding token (no access token) and goes to the driver onboarding, not to /login', async () => {
    const result = await returnTrip('DRIVER', {
      '/invites/accept-as-member': {
        body: {
          onboardingToken: 'onb-token',
          role: 'DRIVER',
          roleLabel: 'Motorista',
          companyName: 'Alfa',
          next: 'DRIVER_ONBOARDING',
        },
      },
      '/invite-onboarding': {
        body: {
          role: 'DRIVER',
          roleLabel: 'Motorista',
          companyName: 'Alfa',
          prefill: { name: 'Ana Souza', phoneMasked: '(11) 9****-4321' },
          identityEditable: false,
          needsLicense: true,
        },
      },
    });

    expect(result.url).toBe('/convite/cadastro');
    expect(sessionStorage.getItem(INVITE_ONBOARDING_TOKEN_KEY)).toBe('onb-token');
    expect(sessionStorage.getItem('token')).not.toBe('undefined');
    expect(result.calls).toContain('GET /invite-onboarding');
    expect(result.calls).not.toContain('GET /auth/me');
  });

  /** Google takes the app down between the two legs: they share what the TAB keeps, nothing else. */
  describe('a vehicle owner, from the link in the e-mail', () => {
    const invite = (accountKind: 'NEW' | 'EXISTING'): Record<string, Reply> => ({
      '/invites/validate': {
        body: {
          state: 'PENDING',
          companyName: 'Alfa',
          roleLabel: 'Proprietário',
          roleCode: 'VEHICLE_OWNER',
          accountKind,
        },
      },
    });

    async function leaveForGoogle(): Promise<void> {
      const login = vi.spyOn(LoginService.prototype, 'loginWithGoogle').mockReturnValue(undefined);
      configure([impersonationInterceptor, authInterceptor, errorInterceptor]);
      const page = await drive('/convite?token=tok-123', invite('NEW'));
      page.root.querySelector<HTMLButtonElement>('[data-testid="owner-invite-google"]')?.click();

      expect(login).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
      TestBed.resetTestingModule();
    }

    it('opens the owner area after Google, with no CPF and no e-mail code on the way', async () => {
      await leaveForGoogle();
      // The Google login of the invited address is what turns the account into an existing one.
      const result = await returnTrip('VEHICLE_OWNER', invite('EXISTING'));

      expect(result.url).toBe('/proprietario');
      expect(result.text).toContain('Antônio');
      expect(result.calls.filter((call) => call.startsWith('POST /invites/accept'))).toEqual([
        'POST /invites/accept-as-member',
      ]);
      expect(result.calls).toContain('GET /owner-area/me');
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBeNull();
    });

    it('with ANOTHER Google account stays on the invite and says why', async () => {
      await leaveForGoogle();
      const result = await returnTrip('VEHICLE_OWNER', {
        ...invite('NEW'),
        '/invites/accept-as-member': {
          status: 403,
          body: { code: 'INVITE_EMAIL_MISMATCH', message: 'x' },
        },
      });

      expect(result.url).toBe('/convite');
      expect(result.text).toContain('Este convite foi enviado para outro e-mail');
      expect(sessionStorage.getItem(PENDING_INVITE_TOKEN_KEY)).toBe('tok-123');
    });
  });
});
