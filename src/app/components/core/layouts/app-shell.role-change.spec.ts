import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { environment } from '../../../../environments/environment';
import { BillingAccessService } from '../../../services/billing-access.service';
import { authInterceptor } from '../../../services/auth.interceptor';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { PermissionSet, STAFF_SETS, jwt } from '../../../services/staff-access.testing';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { AppShell } from './app-shell';
import { LayoutStore } from './layout.store';

// The worker is reused: a lazy import still open at the end breaks that file for the next specs.
afterAll(() => vi.dynamicImportSettled());

/**
 * The owner changes the role with the tab open. The server already answers by the new role and
 * refuses nothing by itself (a promotion never does), so it is the next click that finds out: the
 * menu follows, with no reload, no new login and nothing lost on the page.
 */
@Component({
  template: `<input data-field aria-label="Descrição" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FormPage {}

const API = environment.apiUrl;
/** By the path: the interceptor adds a parameter to every address. */
const asks = (path: string) => (request: { url: string }) => request.url === `${API}${path}`;
const ME = asks('/auth/me');
const SELECT = asks('/auth/select-company/c1');
const MEMBERS = '/configuracoes/membros';
/** What only the owner and the manager have, and what the example of the team does not. */
const MANAGER_ONLY = [MEMBERS, '/configuracoes'];

type Role = 'MANAGER' | 'STAFF';
const token = (role: Role) => jwt({ sub: 'u1', role, companyId: 'c1' });
const companies = (role: Role) => [{ companyId: 'c1', companyName: 'Locadora Exemplo', role }];
const me = (role: Role, set: PermissionSet | null) => ({
  id: 'u1',
  companies: companies(role),
  access: set ? { name: 'Oficina', permissions: set } : null,
});

describe.each([
  { where: 'desktop', mobile: false },
  { where: 'phone', mobile: true },
])('AppShell: the role changes with the tab open ($where)', ({ mobile }) => {
  let fixture: ComponentFixture<AppShell>;
  let http: HttpTestingController;
  let router: Router;

  beforeAll(async () => {
    await import('../dock/menu-sheet');
  });

  afterEach(() => {
    fixture?.destroy();
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: FormPage }]),
        provideNoopAnimations(),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideUiNextOn(),
        {
          provide: BillingAccessService,
          useValue: {
            load: () => of(null),
            loaded: signal(false),
            isBlocked: signal(false),
            status: signal(null),
            reason: signal<string | null>(null),
            blockedReason: signal(null),
          },
        },
        {
          provide: NotificationFeedService,
          useValue: {
            items: signal([]),
            loading: signal(false),
            unreadCount: signal(0),
            startPolling: vi.fn(),
            stopPolling: vi.fn(),
            load: vi.fn(),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  const el = () => fixture.nativeElement as HTMLElement;

  async function enter(role: Role, set: PermissionSet | null): Promise<void> {
    sessionStorage.setItem('token', token(role));
    sessionStorage.setItem('onboardingCompleted', 'true');
    sessionStorage.setItem('selectedCompanyId', 'c1');
    sessionStorage.setItem('selectedRole', role);
    sessionStorage.setItem('userCompanies', JSON.stringify(companies(role)));
    if (set) {
      const access = { companyId: 'c1', name: 'Oficina', permissions: set };
      sessionStorage.setItem('staffAccess', JSON.stringify(access));
    }
    TestBed.inject(LayoutStore).isMobile.set(mobile);
    await router.navigateByUrl('/veiculos/v1/editar');
    vi.stubGlobal('innerWidth', mobile ? 390 : 1280);
    fixture = TestBed.createComponent(AppShell);
    await settled();
  }

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** The answers of the server by the role the owner gave now; every other read stays open. */
  async function answerAs(role: Role, set: PermissionSet | null): Promise<void> {
    for (const read of http.match(ME)) read.flush(me(role, set));
    for (const ask of http.match(SELECT))
      ask.flush({ token: token(role), kind: 'ACCESS' });
    await settled();
  }

  /** Every route the person is offered: the column, or the bar with the sheet of the phone. */
  const offered = () => {
    const menu = mobile ? 'app-shell-dock, app-menu-sheet' : 'app-sidebar';
    return [...el().ownerDocument.querySelectorAll(menu)].flatMap((area) =>
      [...area.querySelectorAll('a[href]')].map((a) => a.getAttribute('href') ?? ''),
    );
  };
  const openEverything = async () => {
    if (mobile) TestBed.inject(LayoutStore).openMobile();
    else {
      // The menu of the team may have no closed group: pressing the menu itself counts.
      el().querySelector<HTMLElement>('app-sidebar nav')!.click();
      el()
        .querySelectorAll<HTMLElement>('app-sidebar [data-nav-group] > button[aria-expanded=false]')
        .forEach((group) => group.click());
    }
    await settled();
    // The sheet of the phone is another file: the bar alone is not the whole menu yet.
    const menu = mobile ? 'app-menu-sheet' : 'app-sidebar';
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el().ownerDocument.querySelectorAll(`${menu} a[href]`).length).toBeGreaterThan(4);
    });
  };

  const CASES: readonly [string, Role, PermissionSet | null, Role, PermissionSet | null][] = [
    ['team to manager', 'STAFF', STAFF_SETS.Oficina, 'MANAGER', null],
    ['manager to team', 'MANAGER', null, 'STAFF', STAFF_SETS.Oficina],
  ];

  it.each(CASES)('%s: the next page opened brings the menu of the new role', async (...the) => {
    const [, from, before, to, after] = the;
    await enter(from, before);
    await answerAs(from, before);
    await router.navigateByUrl('/veiculos');
    await settled();
    await answerAs(to, after);
    await openEverything();
    await answerAs(to, after);
    expect(MANAGER_ONLY.some((route) => offered().includes(route))).toBe(to === 'MANAGER');
    expect(offered().includes('/gastos')).toBe(to === 'MANAGER');
    expect(sessionStorage.getItem('token')).toBe(token(to));
  });

  it.each(CASES)('%s: opening the menu is enough', async (...the) => {
    const [, from, before, to, after] = the;
    await enter(from, before);
    await answerAs(from, before);
    await openEverything();
    await answerAs(to, after);
    expect(sessionStorage.getItem('token')).toBe(token(to));
    // A group that has just appeared comes closed.
    await openEverything();
    expect(MANAGER_ONLY.some((route) => offered().includes(route))).toBe(to === 'MANAGER');
  });

  it.each(CASES)('%s: an open form keeps what was typed', async (...the) => {
    const [, from, before, to, after] = the;
    await enter(from, before);
    await answerAs(from, before);
    const field = el().querySelector<HTMLInputElement>('[data-field]')!;
    field.value = 'troca de óleo';
    await openEverything();
    await answerAs(to, after);
    expect(sessionStorage.getItem('token')).toBe(token(to));
    expect(router.url).toBe('/veiculos/v1/editar');
    expect(el().querySelector('[data-field]')).toBe(field);
    expect(field.value).toBe('troca de óleo');
  });

  it('a filter in the address reads nothing; the owner and the driver neither', async () => {
    await enter('MANAGER', null);
    await answerAs('MANAGER', null);
    await router.navigateByUrl('/veiculos/v1/editar?aba=fotos');
    http.expectNone(ME);
    sessionStorage.setItem('token', jwt({ sub: 'u1', role: 'OWNER', companyId: 'c1' }));
    await router.navigateByUrl('/multas');
    http.expectNone(ME);
    sessionStorage.setItem('token', jwt({ sub: 'u1', role: 'DRIVER', companyId: 'c1' }));
    await router.navigateByUrl('/veiculos');
    http.expectNone(ME);
  });
});
