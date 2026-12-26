import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../environments/environment';
import { LayoutStore } from '../components/core/layouts/layout.store';
import { AccessSyncService } from './access-sync.service';
import { AuthService } from './auth.service';
import { errorInterceptor } from './error.interceptor';
import { OWNED_HTTP_ERRORS, SILENT_HTTP_ERRORS } from './http-errors.context';
import { IMPERSONATION_STATE_KEY } from './impersonation.context';
import { NotificationService } from './notification.service';
import { SessionService } from './session.service';
import { PermissionSet, STAFF_SETS, jwt } from './staff-access.testing';

/**
 * FEAT-0760 — a change of access made by the owner reaches the person without a new login: when the
 * page loads, when the company is switched, and when the server refuses a route (403).
 */
const ME = `${environment.apiUrl}/auth/me`;
const select = (id: string) => `${environment.apiUrl}/auth/select-company/${id}`;
const REFUSED = {
  code: 'STAFF_SCOPE_FORBIDDEN',
  message: 'Seu acesso não permite isso. Fale com o dono da empresa.',
};

const token = (role: string | null, companyId: string | null = 'c1') =>
  jwt({ sub: 'u1', ...(role ? { role } : {}), ...(companyId ? { companyId } : {}) });

const me = (role: string, permissions: PermissionSet | null, companyId = 'c1') => ({
  id: 'u1',
  name: 'Ana',
  email: 'ana@example.test',
  hasCompletedOnboarding: true,
  systemRole: 'USER',
  features: [],
  companies: [{ companyId, companyName: 'Locadora Exemplo', role }],
  access: permissions ? { name: 'Financeiro', permissions } : null,
});

describe('access of the team, read again without a new login', () => {
  let http: HttpTestingController;
  let session: SessionService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  const stored = (): { companyId: string; permissions: PermissionSet } | null =>
    JSON.parse(sessionStorage.getItem('staffAccess') ?? 'null');
  const messages = () =>
    TestBed.inject(NotificationService)
      .notifications()
      .map((n) => n.message);

  describe('when the page loads', () => {
    let done: Mock<() => void>;
    const load = () => {
      done = vi.fn<() => void>();
      TestBed.inject(AuthService).refreshFeaturesOnce().subscribe(done);
    };

    it('the set of the person is read again', () => {
      session.setToken(token('STAFF'));
      load();
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Financeiro));
      expect(stored()).toMatchObject({ companyId: 'c1', permissions: { CHARGES: 'MANAGE' } });
      expect(done).toHaveBeenCalled();
    });

    it('the token is renewed when its role is not the one of /auth/me', () => {
      session.setToken(token('MANAGER'));
      session.setItem('selectedCompanyId', 'c1');
      load();
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Administrativo));
      http.expectOne(select('c1')).flush({ token: token('STAFF'), kind: 'ACCESS' });
      expect(session.getCompanyRoleFromToken()).toBe('STAFF');
      expect(stored()?.permissions['RENTALS']).toBe('MANAGE');
      expect(sessionStorage.getItem('selectedRole')).toBe('STAFF');
      expect(done).toHaveBeenCalled();
    });

    it('a person of the team who became manager stops being bound by the old set', () => {
      session.setToken(token('STAFF'));
      sessionStorage.setItem(
        'staffAccess',
        JSON.stringify({ companyId: 'c1', name: 'x', permissions: STAFF_SETS.Oficina }),
      );
      load();
      http.expectOne(ME).flush(me('MANAGER', null));
      http.expectOne(select('c1')).flush({ token: token('MANAGER'), kind: 'ACCESS' });
      expect(session.getCompanyRoleFromToken()).toBe('MANAGER');
      expect(stored()).toBeNull();
    });

    it.each(['OWNER', 'MANAGER', 'DRIVER', 'VEHICLE_OWNER'])(
      '%s with the same role: one read, no renewal, nothing stored',
      (role) => {
        const before = token(role);
        session.setToken(before);
        load();
        http.expectOne(ME).flush(me(role, null));
        expect(session.getToken()).toBe(before);
        expect(stored()).toBeNull();
        expect(done).toHaveBeenCalled();
      },
    );

    it('a refused renewal keeps the session and lets the page open', () => {
      session.setToken(token('MANAGER'));
      load();
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Financeiro));
      http.expectOne(select('c1')).flush({}, { status: 403, statusText: 'Forbidden' });
      expect(session.getCompanyRoleFromToken()).toBe('MANAGER');
      expect(messages()).toEqual([]);
      expect(done).toHaveBeenCalled();
    });

    it('the token of another company is never renewed by the role of this one', () => {
      session.setToken(token('MANAGER', 'c2'));
      load();
      http.expectOne(ME).flush(me('STAFF', null));
      expect(done).toHaveBeenCalled();
    });
  });

  describe('at the login', () => {
    it('STAFF: the access of the company that opened is read after its token', () => {
      session.setToken(token(null, null));
      const done = vi.fn<() => void>();
      TestBed.inject(AuthService).getMe().subscribe(done);
      http.expectOne(ME).flush(me('STAFF', null));
      http.expectOne(select('c1')).flush({ token: token('STAFF') });
      expect(done).not.toHaveBeenCalled();
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Financeiro));
      expect(stored()?.companyId).toBe('c1');
      expect(done).toHaveBeenCalled();
    });

    it('STAFF: a failed reading does not stop the login, and stores nothing', () => {
      session.setToken(token(null, null));
      const done = vi.fn<() => void>();
      TestBed.inject(AuthService).getMe().subscribe(done);
      http.expectOne(ME).flush(me('STAFF', null));
      http.expectOne(select('c1')).flush({ token: token('STAFF') });
      http.expectOne(ME).flush({}, { status: 500, statusText: 'Server Error' });
      expect(stored()).toBeNull();
      expect(done).toHaveBeenCalled();
    });

    it.each(['OWNER', 'MANAGER', 'DRIVER'])('%s: the same two requests as before', (role) => {
      session.setToken(token(null, null));
      const done = vi.fn<() => void>();
      TestBed.inject(AuthService).getMe().subscribe(done);
      http.expectOne(ME).flush(me(role, null));
      http.expectOne(select('c1')).flush({ token: token(role) });
      expect(done).toHaveBeenCalled();
    });
  });

  describe('when the company is switched', () => {
    it('the access of the new company is read before its first page', () => {
      session.setToken(token('OWNER', 'c-own'));
      session.setItem('selectedCompanyId', 'c-own');
      const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      const layout = TestBed.inject(LayoutStore);
      layout.selectTenant({ id: 'c1', name: 'Locadora Exemplo', role: 'STAFF', initial: 'L' });
      http.expectOne(select('c1')).flush({ token: token('STAFF') });
      expect(go).not.toHaveBeenCalled();

      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Oficina));
      expect(stored()?.companyId).toBe('c1');
      expect(go).toHaveBeenCalledWith('/trocando-empresa', { skipLocationChange: true });
      // The list of companies is read after every switch, as always.
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Oficina));
      http.match((req) => req.url.includes('/notifications/'));
    });
  });

  describe('when the server refuses a route', () => {
    beforeEach(() => {
      session.setToken(token('STAFF'));
      sessionStorage.setItem(
        'staffAccess',
        JSON.stringify({ companyId: 'c1', name: 'x', permissions: STAFF_SETS.Financeiro }),
      );
    });

    const ask = (path: string, context?: HttpContext) =>
      TestBed.inject(HttpClient)
        .get(`${environment.apiUrl}${path}`, context ? { context } : {})
        .subscribe({ error: () => undefined });
    const refuse = (path: string) =>
      http
        .expectOne(`${environment.apiUrl}${path}`)
        .flush(REFUSED, { status: 403, statusText: 'Forbidden' });

    it('says the sentence once and reads the access once, however many requests were refused', () => {
      ask('/expenses');
      ask('/ipva');
      refuse('/expenses');
      refuse('/ipva');
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Oficina));
      expect(messages()).toEqual([REFUSED.message]);
      expect(stored()?.permissions['EXPENSES']).toBe('NONE');
    });

    it('a screen that owns its errors gets no toast, and the access is still read', () => {
      ask('/expenses', new HttpContext().set(OWNED_HTTP_ERRORS, true));
      refuse('/expenses');
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Financeiro));
      expect(messages()).toEqual([]);
    });

    it('a silent request stays silent', () => {
      ask('/expenses', new HttpContext().set(SILENT_HTTP_ERRORS, true));
      refuse('/expenses');
      expect(messages()).toEqual([]);
    });

    it('a failed reading keeps what the session had and asks nothing more', () => {
      ask('/expenses');
      refuse('/expenses');
      http.expectOne(ME).flush(REFUSED, { status: 403, statusText: 'Forbidden' });
      expect(stored()?.permissions['CHARGES']).toBe('MANAGE');
      expect(messages()).toEqual([REFUSED.message]);
    });

    it('a token that still says MANAGER is renewed', () => {
      session.setToken(token('MANAGER'));
      ask('/billing/plans');
      refuse('/billing/plans');
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Financeiro));
      http.expectOne(select('c1')).flush({ token: token('STAFF') });
      expect(session.getCompanyRoleFromToken()).toBe('STAFF');
    });

    it('any other 403 is still "Acesso negado" and reads nothing', () => {
      ask('/expenses');
      http
        .expectOne(`${environment.apiUrl}/expenses`)
        .flush({ message: 'x' }, { status: 403, statusText: 'Forbidden' });
      expect(messages()).toEqual(['Acesso negado']);
    });
  });

  it('a support session never reads nor renews', () => {
    session.setToken(jwt({ impersonation: true, companyId: 'c1', sub: 'admin', jti: 'j' }));
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    session.setItem(
      IMPERSONATION_STATE_KEY,
      JSON.stringify({ sessionId: 's1', companyId: 'c1', expiresAt }),
    );
    expect(session.getCompanyRoleFromToken()).toBe('OWNER');
    TestBed.inject(AuthService).refreshFeaturesOnce().subscribe();
    TestBed.inject(AccessSyncService).ensure().subscribe();
    TestBed.inject(AccessSyncService).refresh().subscribe();
    http.expectNone(ME);
    expect(session.getItem('staffAccess')).toBeNull();
  });
});
