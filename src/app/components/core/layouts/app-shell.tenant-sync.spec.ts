import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Component, inject, signal } from '@angular/core';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { AppShell } from './app-shell';
import { LayoutStore } from './layout.store';
import { CompanySelectionService } from '../../../services/company-selection.service';
import { BillingAccessService } from '../../../services/billing-access.service';
import { SessionService } from '../../../services/session.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { ImpersonationService } from '../../../services/impersonation.service';

@Component({ template: '' })
class Blank {}

/** Holds the company it was born in, like the cards of a page. */
@Component({ template: '<p data-company-page>{{ company }}</p>' })
class CompanyPage {
  protected readonly company = inject(SessionService).getItem('selectedCompanyId');
}

/**
 * The LayoutStore is a root singleton that used to read `userCompanies` ONCE, at construction.
 * The cookie banner lives in the root component and injects the store, so on a fresh tab the
 * store is built on the LOGIN page, with an empty session — and login does not reload the
 * page. The sidebar then said "Sem Empresa" for someone who owns companies, until a reload.
 *
 * These specs build the store BEFORE the session exists (what the banner does at boot), write
 * the session the way `AuthService.writeSession` does, and only then mount the shell.
 */
describe('AppShell — sidebar company after a login without reload', () => {
  let storage: Record<string, string>;

  beforeEach(() => {
    storage = {};
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: SessionService,
          useValue: {
            getItem: (key: string) => storage[key] ?? null,
            setItem: (key: string, value: string) => {
              storage[key] = value;
            },
            removeItem: (key: string) => {
              delete storage[key];
            },
            isOnboardingCompleted: () => false,
            isPlatformAdmin: () => false,
            getCompanyRoleFromToken: () => null,
            getCompanyIdFromToken: () => null,
          },
        },
        { provide: ImpersonationService, useValue: { active: signal(false) } },
        {
          provide: BillingAccessService,
          useValue: {
            load: () => of(null),
            isBlocked: signal(false),
            status: signal(null),
            reason: signal<string | null>(null), blockedReason: signal(null),
          },
        },
        {
          provide: NotificationFeedService,
          useValue: {
            items: signal([]),
            loading: signal(false),
            error: signal<string | null>(null),
            unreadCount: signal(0),
            list: vi.fn().mockReturnValue(of({ content: [], page: 0, size: 10, total: 0 })),
            markRead: vi.fn().mockReturnValue(of(void 0)),
            markAllRead: vi.fn().mockReturnValue(of({ count: 0 })),
            refreshUnreadCount: vi.fn().mockReturnValue(of({ count: 0 })),
            startPolling: vi.fn(),
            stopPolling: vi.fn(),
            syncTenant: vi.fn(),
          },
        },
      ],
    });
  });

  function login(companies: { companyId: string; companyName: string; role: string }[], selected?: string): void {
    storage['userCompanies'] = JSON.stringify(companies);
    if (selected) storage['selectedCompanyId'] = selected;
  }

  function mountShell(): HTMLElement {
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function sidebarText(host: HTMLElement): string {
    return host.querySelector('app-sidebar')?.textContent ?? '';
  }

  it('store built on the login page: the shell shows the selected company, not "Sem Empresa"', () => {
    const store = TestBed.inject(LayoutStore); // the cookie banner, at boot
    expect(store.selectedTenant().name).toBe('Sem Empresa');

    login(
      [
        { companyId: 'c-drv', companyName: 'Frota Alheia', role: 'DRIVER' },
        { companyId: 'c-own', companyName: 'Mycarshub', role: 'OWNER' },
        { companyId: 'c-tst', companyName: 'Teste', role: 'OWNER' },
      ],
      'c-own',
    );
    const host = mountShell();

    expect(store.selectedTenant().name).toBe('Mycarshub');
    expect(store.currentCompanyId()).toBe('c-own');
    expect(sidebarText(host)).toContain('Mycarshub');
    expect(sidebarText(host)).not.toContain('Sem Empresa');
  });

  it('the switcher list is the logged-in user companies, so switching still works', () => {
    const store = TestBed.inject(LayoutStore);
    login(
      [
        { companyId: 'c-own', companyName: 'Mycarshub', role: 'OWNER' },
        { companyId: 'c-tst', companyName: 'Teste', role: 'OWNER' },
      ],
      'c-own',
    );
    mountShell();

    expect(store.tenants().map((t) => t.id)).toEqual(['c-own', 'c-tst']);
    expect(store.showSwitcher()).toBe(true);
  });

  it('logout then login as someone else: the previous user company does not survive', () => {
    login([{ companyId: 'c-old', companyName: 'Empresa Anterior', role: 'OWNER' }], 'c-old');
    const store = TestBed.inject(LayoutStore);
    expect(store.selectedTenant().name).toBe('Empresa Anterior');

    storage = {};
    login([{ companyId: 'c-new', companyName: 'Empresa Nova', role: 'MANAGER' }], 'c-new');
    const host = mountShell();

    expect(store.selectedTenant().name).toBe('Empresa Nova');
    expect(sidebarText(host)).not.toContain('Empresa Anterior');
  });

  it('admin with no company at all: "Sem Empresa" is still the honest answer', () => {
    const store = TestBed.inject(LayoutStore);
    login([]);
    const host = mountShell();

    expect(store.selectedTenant().name).toBe('Sem Empresa');
    expect(sidebarText(host)).toContain('Sem Empresa');
  });

  it('a tap during the switch: the page of the previous company is destroyed at once and never comes back', async () => {
    TestBed.overrideProvider(CompanySelectionService, {
      useValue: { select: () => of('token'), refreshCompaniesFromMe: () => of([]) },
    });
    login(
      [
        { companyId: 'c-own', companyName: 'Mycarshub', role: 'OWNER' },
        { companyId: 'c-tst', companyName: 'Teste', role: 'OWNER' },
      ],
      'c-own',
    );
    let guards!: (ok: boolean) => void;
    const router = TestBed.inject(Router);
    // The person is already at home: the hardest case, because going home changes no address.
    router.resetConfig([
      { path: 'trocando-empresa', canActivate: [() => new Promise<boolean>((r) => (guards = r))], component: Blank },
      { path: 'dashboard', component: CompanyPage },
    ]);
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    await router.navigateByUrl('/dashboard');
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const page = () => host.querySelector('[data-company-page]')?.textContent;
    expect(page()).toBe('c-own');

    const store = TestBed.inject(LayoutStore);
    store.selectTenant(store.tenants().find((tenant) => tenant.id === 'c-tst')!);
    fixture.detectChanges();
    expect(page()).toBeUndefined();
    // The menu, with "Sair", stays reachable while the guards answer.
    expect(host.querySelector('app-sidebar')!.closest('[inert]')).toBeNull();

    await vi.waitFor(() => expect(guards).toBeDefined());
    // Cancels the pivot.
    void router.navigateByUrl('/dashboard');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(page()).toBe('c-tst');
    });
    expect(router.url).toBe('/dashboard');
  });

  it.each([
    ['opens: the switch ends there, in the new company', true],
    ['never answers: the app loads again at home', false],
  ])('a tap while home is still opening, and the tapped page %s', async (_, answers) => {
    TestBed.overrideProvider(CompanySelectionService, {
      useValue: { select: () => of('token'), refreshCompaniesFromMe: () => of([]) },
    });
    login(
      [
        { companyId: 'c-own', companyName: 'Mycarshub', role: 'OWNER' },
        { companyId: 'c-tst', companyName: 'Teste', role: 'OWNER' },
      ],
      'c-own',
    );
    const never = () => new Promise<boolean>(() => undefined);
    const homeGuard = vi.fn(never);
    const router = TestBed.inject(Router);
    router.resetConfig([
      { path: 'trocando-empresa', component: Blank },
      { path: 'dashboard', canActivate: [homeGuard], component: Blank },
      { path: 'veiculos', component: CompanyPage },
      { path: 'multas', canActivate: [answers ? () => true : never], component: CompanyPage },
    ]);
    const fixture = TestBed.createComponent(AppShell);
    await router.navigateByUrl('/veiculos');
    fixture.detectChanges();
    const page = () =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-company-page]')?.textContent;
    expect(page()).toBe('c-own');

    vi.useFakeTimers();
    try {
      const store = TestBed.inject(LayoutStore);
      const load = vi
        .spyOn(store as unknown as { loadAgain(path: string): void }, 'loadAgain')
        .mockReturnValue(undefined);
      store.selectTenant(store.tenants().find((tenant) => tenant.id === 'c-tst')!);
      await vi.advanceTimersByTimeAsync(100);
      expect(homeGuard).toHaveBeenCalledOnce();

      void router.navigateByUrl('/multas');
      await vi.advanceTimersByTimeAsync(100);
      fixture.detectChanges();
      expect(page()).toBe(answers ? 'c-tst' : undefined);

      await vi.advanceTimersByTimeAsync(20_000);
      expect(load.mock.calls).toEqual(answers ? [] : [['/dashboard']]);
    } finally {
      vi.useRealTimers();
    }
  });
});
