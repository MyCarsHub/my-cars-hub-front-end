import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../environments/environment';
import { LayoutStore } from '../components/core/layouts/layout.store';
import { injectNavMenu } from '../components/sidebar/nav-menu';
import { AccessService } from './access.service';
import { AccessSyncService } from './access-sync.service';
import { errorInterceptor } from './error.interceptor';
import { NotificationService } from './notification.service';
import { accessGuard } from './role.guard';
import { ROUTE_ACCESS } from './route-access';
import { PermissionSet, STAFF_SETS, jwt } from './staff-access.testing';

const API = environment.apiUrl;
const ME = `${API}/auth/me`;

const token = (role: string, companyId = 'c1') => jwt({ sub: 'u1', role, companyId });
const me = (role: string, permissions: PermissionSet | null = null) => ({
  id: 'u1',
  companies: [{ companyId: 'c1', companyName: 'Locadora Exemplo', role }],
  access: permissions ? { name: 'Financeiro', permissions } : null,
});

/** What keeps the session in step with what the owner decided, one protection at a time. */
describe('AccessSyncService', () => {
  let http: HttpTestingController;
  let router: Router;
  let sync: AccessSyncService;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'gastos', canActivate: [accessGuard(ROUTE_ACCESS.expenses)], children: [] },
          { path: 'dashboard', canActivate: [accessGuard(ROUTE_ACCESS.dashboard)], children: [] },
          { path: 'alugueis', canActivate: [accessGuard(ROUTE_ACCESS.rentals)], children: [] },
          {
            path: 'meu-painel',
            canActivate: [accessGuard(ROUTE_ACCESS.driverPanel)],
            children: [],
          },
          { path: 'proprietario', children: [] },
        ]),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    sync = TestBed.inject(AccessSyncService);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
    sessionStorage.clear();
  });

  const enter = (role: string, permissions?: PermissionSet) => {
    sessionStorage.setItem('token', token(role));
    if (permissions) {
      const access = { companyId: 'c1', name: 'x', permissions };
      sessionStorage.setItem('staffAccess', JSON.stringify(access));
    }
  };
  const stored = () => JSON.parse(sessionStorage.getItem('staffAccess') ?? 'null');
  const refused = (code: string) => {
    TestBed.inject(HttpClient)
      .get(`${API}/expenses`)
      .subscribe({ error: () => undefined });
    http.expectOne(`${API}/expenses`).flush({ code }, { status: 403, statusText: 'Forbidden' });
  };
  const renew = (role: string) =>
    http.expectOne(`${API}/auth/select-company/c1`).flush({ token: token(role), kind: 'ACCESS' });

  describe('the page on screen after a refusal', () => {
    it('is left when the person no longer opens it', async () => {
      enter('STAFF', STAFF_SETS.Financeiro);
      await router.navigateByUrl('/gastos');
      expect(router.url).toBe('/gastos');
      refused('STAFF_SCOPE_FORBIDDEN');
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Oficina));
      await vi.waitFor(() => expect(router.url).toBe('/alugueis'));
    });

    it('stays when the person still opens it', async () => {
      enter('STAFF', STAFF_SETS.Financeiro);
      await router.navigateByUrl('/gastos');
      const go = vi.spyOn(router, 'navigateByUrl');
      refused('STAFF_SCOPE_FORBIDDEN');
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Financeiro));
      expect(go).not.toHaveBeenCalled();
    });

    it.each([
      ['DRIVER', 'DRIVER_SCOPE_FORBIDDEN', '/meu-painel'],
      ['VEHICLE_OWNER', 'VEHICLE_OWNER_SCOPE_FORBIDDEN', '/proprietario'],
    ])(
      'moved from the team to %s with the tab open: new token and new home',
      async (role, code, home) => {
        enter('STAFF', STAFF_SETS.Financeiro);
        await router.navigateByUrl('/gastos');
        refused(code);
        http.expectOne(ME).flush(me(role));
        renew(role);
        await vi.waitFor(() => expect(router.url).toBe(home));
        expect(TestBed.inject(NotificationService).notifications()).toEqual([]);
        expect(stored()).toBeNull();
      },
    );

    it('a driver refused by the scope of the driver reads nothing, as before', () => {
      enter('DRIVER');
      refused('DRIVER_SCOPE_FORBIDDEN');
      http.expectNone(ME);
    });
  });

  it('the access of one company is never kept as the access of another', () => {
    enter('STAFF');
    const done = vi.fn<() => void>();
    sync.ensure().subscribe(done);
    const asked = http.expectOne(ME);
    sessionStorage.setItem('token', token('STAFF', 'c2'));
    asked.flush(me('STAFF', STAFF_SETS.Financeiro));
    expect(stored()).toBeNull();
    expect(done).toHaveBeenCalledOnce();
  });

  it('a switch of company asks for itself, without waiting for the answer of the other', () => {
    enter('STAFF');
    const first = vi.fn<() => void>();
    sync.ensure().subscribe(first);
    const ofFirst = http.expectOne(ME);
    sessionStorage.setItem('token', token('STAFF', 'c2'));
    const second = vi.fn<() => void>();
    sync.ensure().subscribe(second);
    sync.reread().subscribe();
    const ofSecond = http.expectOne(ME);
    ofFirst.flush(me('STAFF', STAFF_SETS.Financeiro));
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    // The first one ending does not let go of the second one.
    sync.reread().subscribe();
    http.expectNone(ME);
    ofSecond.flush({ ...me('STAFF', STAFF_SETS.Oficina), companies: [] });
    expect(second).toHaveBeenCalledOnce();
    expect(stored()).toMatchObject({ companyId: 'c2', permissions: STAFF_SETS.Oficina });
  });

  it('a slow answer holds the navigation for three seconds, and no longer', () => {
    vi.useFakeTimers();
    enter('STAFF');
    const done = vi.fn<() => void>();
    sync.ensure().subscribe(done);
    const asked = http.expectOne(ME);
    vi.advanceTimersByTime(2999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledOnce();
    expect(asked.cancelled).toBe(true);
    // The next page asks again.
    sync.ensure().subscribe();
    http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Financeiro));
    expect(stored()?.companyId).toBe('c1');
  });

  it('a list of companies without the kind learns it: the driver with his own car is not invited', () => {
    enter('DRIVER');
    const [mine] = me('DRIVER').companies;
    sessionStorage.setItem('userCompanies', JSON.stringify([mine]));
    const menu = TestBed.runInInjectionContext(() => injectNavMenu());
    const access = TestBed.inject(AccessService);
    expect(menu.ownSpace()).toBe(false);
    expect(access.admits(ROUTE_ACCESS.rentals)).toBe(true);

    sync.reread().subscribe();
    http.expectOne(ME).flush({ ...me('DRIVER'), companies: [{ ...mine, kind: 'PERSONAL' }] });
    expect(menu.ownSpace()).toBe(true);
    expect(access.admits(ROUTE_ACCESS.rentals)).toBe(false);
  });

  describe('what mirrors the role and the set', () => {
    const openMenu = () => TestBed.runInInjectionContext(() => injectNavMenu());
    const routes = (menu: ReturnType<typeof openMenu>) =>
      menu.items().flatMap((item) => [item, ...(item.children ?? [])].map(({ route }) => route));

    it('the list of companies follows a renewed role', () => {
      enter('MANAGER');
      sessionStorage.setItem('userCompanies', JSON.stringify(me('MANAGER').companies));
      sessionStorage.setItem('selectedCompanyId', 'c1');
      const layout = TestBed.inject(LayoutStore);
      TestBed.tick();
      expect(layout.tenants().map(({ role }) => role)).toEqual(['MANAGER']);

      sync.refresh().subscribe();
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Financeiro));
      renew('STAFF');
      TestBed.tick();
      expect(layout.tenants().map(({ role }) => role)).toEqual(['STAFF']);
      expect(layout.selectedTenant().role).toBe('STAFF');
    });

    it('the menu follows a renewed role at once, before the list of companies does', () => {
      enter('MANAGER');
      const menu = openMenu();
      expect(menu.role()).toBe('MANAGER');
      expect(routes(menu)).toContain('/configuracoes/membros');

      sync.refresh().subscribe();
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Oficina));
      renew('STAFF');
      expect(menu.role()).toBe('STAFF');
      expect(routes(menu)).not.toContain('/configuracoes/membros');
    });

    it('the menu follows a new set of the same person', () => {
      enter('STAFF', STAFF_SETS.Financeiro);
      const menu = openMenu();
      expect(routes(menu)).toContain('/gastos');
      sync.refresh().subscribe();
      http.expectOne(ME).flush(me('STAFF', STAFF_SETS.Oficina));
      expect(routes(menu)).not.toContain('/gastos');
      expect(routes(menu)).toContain('/manutencoes');
    });
  });
});
