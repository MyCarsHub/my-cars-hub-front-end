import { ChangeDetectionStrategy, Component, Provider, signal } from '@angular/core';
import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ADMIN_MENU } from '../../../pages/admin/shell/admin-menu';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { BillingAccessService } from '../../../services/billing-access.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { DefaultPageLayout } from '../../layout/default-page-layout/default-page-layout';
import { DRIVER_NAV_ROUTES } from '../../sidebar/driver-nav';
import { NAV_ITEMS, NavItem, buildDriverNavItems } from '../../sidebar/nav-items';
import { visibleNavItems } from '../../sidebar/nav-menu';
import { AppShell } from './app-shell';
import { LayoutStore } from './layout.store';

/**
 * O topo do celular no visual novo (pedido do dono: sem menu hambúrguer), com a casca inteira na
 * tela: nenhuma barra, o título com o sino e a conta, e o menu inteiro a um toque, papel por papel.
 */
@Component({
  template: `<app-default-page-layout title="Veículos" description="Gerencie a frota." />`,
  imports: [DefaultPageLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Page {}

function token(payload: Record<string, unknown>): string {
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + 3600 };
  return `h.${btoa(JSON.stringify(body)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`;
}

const COMPANIES = [
  { companyId: 'c1', companyName: 'Locadora Exemplo', role: 'OWNER' },
  { companyId: 'c2', companyName: 'Segunda Frota', role: 'DRIVER' },
];

describe('AppShell: topo do celular no visual novo', () => {
  let fixture: ComponentFixture<AppShell>;
  let polling: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> };

  // Já baixada, a folha do Menu abre na hora, com a máquina ocupada ou não.
  beforeAll(async () => {
    await import('../dock/menu-sheet');
  });
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });
  afterEach(() => {
    fixture?.destroy();
    sessionStorage.clear();
  });

  async function render(
    role: string | null,
    url: string,
    opts: { admin?: boolean; on?: boolean; companies?: typeof COMPANIES } = {},
  ): Promise<HTMLElement> {
    sessionStorage.setItem(
      'token',
      token({ role, companyId: 'c1', ...(opts.admin ? { system_role: 'PLATFORM_ADMIN' } : {}) }),
    );
    sessionStorage.setItem('onboardingCompleted', 'true');
    sessionStorage.setItem('name', 'Marina Exemplo');
    sessionStorage.setItem('selectedCompanyId', 'c1');
    sessionStorage.setItem(
      'userCompanies',
      JSON.stringify(opts.companies ?? [{ ...COMPANIES[0], role }]),
    );
    polling = { start: vi.fn(), stop: vi.fn() };
    const providers: Provider[] = [
      { provide: ImpersonationService, useValue: { active: signal(false) } },
      {
        provide: BillingAccessService,
        useValue: {
          load: () => of(null),
          loaded: () => false,
          isBlocked: signal(false),
          status: signal(null),
          reason: signal(null),
          blockedReason: signal(null),
        },
      },
      {
        provide: AdminCapabilitiesService,
        useValue: {
          can: () => true,
          capabilities: signal(new Set()),
          self: signal({}),
          ensureLoaded: () => of(null),
        },
      },
      {
        provide: NotificationFeedService,
        useValue: {
          items: signal([]),
          loading: signal(false),
          error: signal(null),
          unreadCount: signal(3),
          list: () => of({ content: [], page: 0, size: 10, total: 0 }),
          refreshUnreadCount: () => of({ count: 3 }),
          startPolling: polling.start,
          stopPolling: polling.stop,
        },
      },
    ];
    TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [
        provideRouter([{ path: '**', component: Page }]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        ...(opts.on === false ? [] : [provideUiNextOn()]),
        ...providers,
      ],
    });
    fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();
    TestBed.inject(LayoutStore).setMobile(true);
    await TestBed.inject(Router).navigateByUrl(url);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
    fixture.detectChanges();
  }

  async function openMenu(host: HTMLElement, button: string): Promise<HTMLElement> {
    host.querySelector<HTMLButtonElement>(button)!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('app-menu-sheet')).not.toBeNull();
    });
    await settle();
    expect(host.querySelector('aside.app-sidebar')).toBeNull();
    return host.querySelector<HTMLElement>('app-menu-sheet')!;
  }

  const HAMBURGER = 'button[aria-label="Abrir menu"]';

  it.each([
    ['OWNER', '/veiculos', false],
    ['MANAGER', '/veiculos', false],
    ['DRIVER', '/meu-painel', false],
    ['OWNER', '/admin', true],
  ])('%s em %s: sem barra de topo e sem ☰; o título divide a linha com o sino e a conta', async (role, url, admin) => {
    const host = await render(role, url, { admin });
    expect(host.querySelector('app-driver-top-bar')).toBeNull();
    expect(host.querySelector(HAMBURGER)).toBeNull();
    const row = host.querySelector('app-page-top')!;
    expect(row.querySelector('h1')?.textContent?.trim()).toBe('Veículos');
    // The server refuses the notifications to a driver: he has no bell, and nobody asks for him.
    const bells = role === 'DRIVER' ? 0 : 1;
    expect(row.querySelectorAll('app-notification-bell').length).toBe(bells);
    expect(row.querySelectorAll('[data-bell-count]').length).toBe(bells);
    if (bells) expect(row.querySelector('[data-bell-count]')?.textContent).toBe('3');
    expect(polling.start.mock.calls.length > 0).toBe(bells > 0);
    expect(row.querySelector('[data-page-account]')?.textContent?.trim()).toBe('M');
    // Nas páginas do menu não há linha de apoio.
    expect(host.querySelector('main')!.textContent).not.toContain('Gerencie a frota.');
    // O tema não fica mais no topo.
    expect(host.querySelector('main [data-theme-toggle]')).toBeNull();
  });

  it.each([
    ['OWNER', '/veiculos', false],
    ['MANAGER', '/veiculos', false],
    ['DRIVER', '/meu-painel', false],
    ['OWNER', '/admin', true],
  ])('%s em %s: a inicial é um link direto para o perfil, sem abrir o menu', async (role, url, admin) => {
    const host = await render(role, url, { admin });
    const account = host.querySelector<HTMLAnchorElement>('[data-page-account]')!;
    expect(account.tagName).toBe('A');
    expect(account.getAttribute('aria-label')).toBe('Seu perfil');
    account.click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/perfil'));
    expect(TestBed.inject(LayoutStore).isMobileOpen()).toBe(false);
  });

  it('com a chave desligada, a barra de hoje fica como está', async () => {
    const host = await render('OWNER', '/veiculos', { on: false });
    expect(host.querySelector(`app-driver-top-bar ${HAMBURGER}`)).not.toBeNull();
    expect(host.querySelector('app-page-top')).toBeNull();
    expect(host.querySelector('main')!.textContent).toContain('Gerencie a frota.');
  });

  it('no computador o tema e o sino moram na página, na linha do título, e rolam com ela', async () => {
    const host = await render('OWNER', '/veiculos');
    TestBed.inject(LayoutStore).setMobile(false);
    await settle();
    expect(host.querySelector('[data-desktop-bar], app-page-top')).toBeNull();
    const tools = host.querySelector('[data-main-scroller] > [data-page-tools]')!;
    expect(tools.querySelector('[data-theme-toggle]')).not.toBeNull();
    expect(host.querySelectorAll('app-notification-bell').length).toBe(1);
    expect(host.querySelector('main h1')?.textContent?.trim()).toBe('Veículos');
  });

  it('no detalhe só o título: voltar mora na barra de baixo', async () => {
    const host = await render('OWNER', '/veiculos/v-1');
    expect(host.querySelector('app-page-top h1')).not.toBeNull();
    expect(host.querySelector('[data-page-corner]')).toBeNull();
    expect(host.querySelector('[data-dock-back]')?.getAttribute('aria-label')).toBe('Voltar para Veículos');
  });

  it.each(['/alugueis/novo', '/veiculos/v-1/editar', '/configuracoes/contratos', '/vistorias/i-1/captura'])(
    '%s não tem a barra de baixo: voltar antes do título, e nenhuma conta para tocar sem querer',
    async (url) => {
      const host = await render('OWNER', url);
      expect(host.querySelector('app-dock, app-dock-detail')).toBeNull();
      expect(host.querySelector('app-page-top [data-page-back]')?.getAttribute('aria-label')).toBe('Voltar');
      expect(host.querySelector('[data-page-account]')).toBeNull();
    },
  );

  it('o voltar vai para a tela de onde a pessoa veio', async () => {
    const host = await render('OWNER', '/relatorios');
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    await router.navigateByUrl('/gastos/novo');
    await settle();
    host.querySelector<HTMLButtonElement>('[data-page-back]')!.click();
    await vi.waitFor(() => expect(router.url).toBe('/relatorios'));
  });

  it.each([
    ['/veiculos/v-1/editar', '/veiculos/v-1'],
    ['/configuracoes/contratos', '/configuracoes'],
    ['/gastos/novo?veiculo=1', '/gastos'],
  ])('num link direto, o voltar de %s leva a %s', async (url, up) => {
    const host = await render('OWNER', url);
    vi.spyOn(TestBed.inject(Location), 'getState').mockReturnValue({ navigationId: 1 });
    host.querySelector<HTMLButtonElement>('[data-page-back]')!.click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe(up));
  });

  it('trocar de página não desliga o contador do sino', async () => {
    await render('OWNER', '/veiculos');
    const alive = () => polling.start.mock.calls.length - polling.stop.mock.calls.length;
    expect(alive()).toBeGreaterThan(0);
    await TestBed.inject(Router).navigateByUrl('/veiculos/v-1');
    await settle();
    expect(alive()).toBeGreaterThan(0);
  });

  /** Tudo o que o ☰ abria: cada endereço do menu do papel, a troca de empresa e o sair. */
  describe('o menu inteiro continua a um toque', () => {
    const routesOf = (items: readonly NavItem[]) =>
      items.flatMap((i) => [i.route, ...(i.children ?? []).map((c) => c.route)]).filter((r): r is string => !!r);

    async function openFrom(host: HTMLElement, button: string): Promise<Set<string>> {
      const menu = await openMenu(host, button);
      const links = [...menu.querySelectorAll('a[href]'), ...host.querySelectorAll('[data-dock-place]')];
      return new Set(links.map((a) => a.getAttribute('href')!.split('?')[0]));
    }

    it.each([
      ['OWNER', '[data-dock-menu]'],
      ['MANAGER', '[data-dock-menu]'],
    ])('%s por %s', async (role, button) => {
      const host = await render(role, '/veiculos');
      const seen = await openFrom(host, button);
      const wanted = routesOf(visibleNavItems(NAV_ITEMS, { role, platformAdmin: false }));
      expect(wanted.length).toBeGreaterThan(15);
      expect(wanted.filter((r) => !seen.has(r))).toEqual([]);
      expect(host.querySelector('[data-menu-logout]')).not.toBeNull();
    });

    it.each([['[data-dock-menu]']])('DRIVER por %s', async (button) => {
      const host = await render('DRIVER', '/meu-painel');
      const seen = await openFrom(host, button);
      const items = buildDriverNavItems(TestBed.inject(DRIVER_NAV_ROUTES));
      const wanted = routesOf(visibleNavItems(items, { role: 'DRIVER', platformAdmin: false }));
      expect(wanted.length).toBeGreaterThan(8);
      expect(wanted.filter((r) => !seen.has(r))).toEqual([]);
      expect(host.querySelector('[data-menu-logout]')).not.toBeNull();
    });

    it('quem é dono de uma e motorista de outra troca de empresa pelo menu', async () => {
      const host = await render('OWNER', '/veiculos', { companies: COMPANIES });
      const menu = await openMenu(host, '[data-dock-menu]');
      menu.querySelector<HTMLButtonElement>('[data-menu-who]')!.click();
      await settle();
      expect(menu.querySelector('[data-menu-account]')!.textContent).toContain('Segunda Frota');
    });

    it('administração', async () => {
      const host = await render('OWNER', '/admin', { admin: true });
      const seen = await openFrom(host, '[data-dock-menu]');
      const wanted = ADMIN_MENU.flatMap((g) => g.items.map((i) => i.route));
      expect(wanted.length).toBeGreaterThan(10);
      expect(wanted.filter((r) => !seen.has(r))).toEqual([]);
    });
  });
});
