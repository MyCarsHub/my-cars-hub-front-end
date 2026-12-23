import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Route,
  Router,
  RouterStateSnapshot,
  provideRouter,
} from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { routes } from '../../../app.routes';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { isRoleGuard } from '../../../services/role.guard';
import { UiNext } from '../../../services/ui-next.service';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import { NAV_ITEMS } from '../../sidebar/nav-items';
import { ADMIN_MENU } from '../../../pages/admin/shell/admin-menu';
import { LayoutStore } from '../layouts/layout.store';
import { DockActionOffer, DockStore } from './dock.store';
import { ShellDock, hasOwnFooter } from './shell-dock';

/**
 * A barra de baixo do visual novo, papel por papel, pelo DOM: o que ela mostra sai dos modelos de
 * menu, então quem não vê o item no menu também não o vê aqui.
 */
@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StubPage {}

@Component({
  template: `<button type="button" appDockAction="Novo ganho" (click)="clicks = clicks + 1"></button>`,
  imports: [DockActionOffer],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PageWithButton {
  clicks = 0;
}

function token(payload: Record<string, unknown>): string {
  const b64 = btoa(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 3600 }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `header.${b64}.signature`;
}

interface Setup {
  role: string | null;
  url: string;
  admin?: boolean;
  /** Capacidades do papel de administração. */
  can?: readonly string[];
  on?: boolean;
  onboarding?: boolean;
  mobile?: boolean;
}

describe('ShellDock', () => {
  let fixture: ComponentFixture<ShellDock>;
  const root = document.documentElement;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });
  afterEach(() => {
    fixture?.destroy();
    sessionStorage.clear();
  });

  async function render(setup: Setup): Promise<HTMLElement> {
    const claims = setup.role ? { role: setup.role, companyId: 'c1' } : {};
    sessionStorage.setItem('token', token(setup.admin ? { ...claims, system_role: 'PLATFORM_ADMIN' } : claims));
    sessionStorage.setItem('onboardingCompleted', String(setup.onboarding ?? true));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: StubPage }]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        setup.on === false
          ? { provide: UiNext, useValue: { on: signal(false) } }
          : provideUiNextOn(),
        {
          provide: AdminCapabilitiesService,
          useValue: {
            capabilities: signal([]),
            self: signal(setup.can ? {} : null),
            can: (code: string) => setup.can?.includes(code) ?? false,
          },
        },
      ],
    });
    TestBed.inject(LayoutStore).isMobile.set(setup.mobile ?? true);
    await TestBed.inject(Router).navigateByUrl(setup.url);
    fixture = TestBed.createComponent(ShellDock);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  const places = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('[data-dock-place]')).map(
      (a) => `${a.getAttribute('aria-label')} ${a.getAttribute('href')}`,
    );
  const lit = (el: HTMLElement) =>
    el.querySelector('[aria-current]')?.getAttribute('aria-label') ?? null;
  const action = (el: HTMLElement) => el.querySelector('[data-dock-action]');

  const COMPANY = ['Início /dashboard', 'Aluguéis /alugueis', 'Frota /veiculos', 'Financeiro /gastos'];

  it.each(['OWNER', 'MANAGER'])('%s: os quatro lugares da locadora e o novo aluguel', async (role) => {
    const el = await render({ role, url: '/dashboard' });
    expect(places(el)).toEqual(COMPANY);
    expect(lit(el)).toBe('Início');
    expect(action(el)?.getAttribute('aria-label')).toBe('Novo aluguel');
    expect(action(el)?.getAttribute('href')).toBe('/alugueis/novo');
  });

  it('DRIVER: os lugares do motorista, sem nada da locadora e sem criar aluguel', async () => {
    const el = await render({ role: 'DRIVER', url: '/meu-painel' });
    expect(places(el).map((p) => p.split(' ')[0])).toEqual(['Início', 'Financeiro', 'Veículo']);
    expect(places(el)[0]).toBe('Início /meu-painel');
    expect(action(el)).toBeNull();
  });

  it('DRIVER em Aluguéis: a lista é dele, criar não', async () => {
    const el = await render({ role: 'DRIVER', url: '/alugueis' });
    expect(lit(el)).toBe('Veículo');
    expect(action(el)).toBeNull();
  });

  it('administração: só o que a capacidade do papel deixa ver', async () => {
    const all = ADMIN_MENU.flatMap((g) => g.items.map((i) => i.capability)).filter((c) => !!c);
    const el = await render({ role: 'OWNER', admin: true, url: '/admin', can: all as string[] });
    expect(places(el).map((p) => p.split(' ')[0])).toEqual([
      'Início',
      'Empresas',
      'Dinheiro',
      'Operação',
    ]);
  });

  it('administração sem resposta do servidor: nenhum lugar, então nenhuma barra', async () => {
    const el = await render({ role: 'OWNER', admin: true, url: '/admin' });
    expect(el.querySelector('app-dock')).toBeNull();
  });

  it('sessão sem papel de empresa: nada da locadora', async () => {
    const el = await render({ role: null, url: '/perfil' });
    expect(places(el)).not.toContain('Aluguéis /alugueis');
    expect(places(el)).not.toContain('Frota /veiculos');
  });

  it('dentro de um grupo o lugar dele acende e o + é o da lista', async () => {
    const el = await render({ role: 'OWNER', url: '/multas?status=PENDING' });
    expect(lit(el)).toBe('Frota');
    expect(el.querySelector('[aria-current]')?.getAttribute('aria-current')).toBe('true');
    expect(action(el)?.getAttribute('href')).toBe('/multas/novo');
  });

  it('no detalhe de um registro o lugar continua aceso e o + sai', async () => {
    const el = await render({ role: 'OWNER', url: '/veiculos/v-1' });
    expect(lit(el)).toBe('Frota');
    expect(action(el)).toBeNull();
  });

  it('página que só existe no Menu: nenhum lugar aceso, e o Menu abre a gaveta inteira', async () => {
    const el = await render({ role: 'OWNER', url: '/anotacoes' });
    expect(lit(el)).toBeNull();
    const menu = el.querySelector<HTMLButtonElement>('[data-dock-menu]')!;
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    menu.click();
    fixture.detectChanges();
    expect(TestBed.inject(LayoutStore).isMobileOpen()).toBe(true);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
  });

  it.each([
    '/alugueis/novo',
    '/veiculos/v-1/editar',
    '/vistorias/nova',
    '/vistorias/i-1/captura',
    '/admin/preco-multas',
    '/adicionar-locadora',
    '/configuracoes/contratos',
  ])('%s tem rodapé próprio: a barra sai e devolve o espaço', async (url) => {
    const el = await render({ role: 'OWNER', admin: true, can: ['X'], url });
    expect(el.querySelector('app-dock')).toBeNull();
    expect(root.style.getPropertyValue('--dock-h')).toBe('');
  });

  it.each(['/configuracoes', '/configuracoes/contato'])('%s não tem rodapé: a barra fica', async (url) => {
    const el = await render({ role: 'OWNER', url });
    expect(el.querySelector('app-dock')).not.toBeNull();
  });

  it('um detalhe não tem rodapé próprio', () => {
    expect(hasOwnFooter('/alugueis/novo-id-1')).toBe(false);
    expect(hasOwnFooter('/alugueis')).toBe(false);
  });

  it.each([
    ['chave desligada', { on: false }],
    ['computador', { mobile: false }],
    ['cadastro por terminar', { onboarding: false }],
  ])('%s: sem barra e sem reservar espaço', async (_, extra) => {
    const el = await render({ role: 'OWNER', url: '/dashboard', ...extra });
    expect(el.querySelector('app-dock')).toBeNull();
    expect(root.style.getPropertyValue('--dock-h')).toBe('');
    expect(TestBed.inject(DockStore).visible()).toBe(false);
  });

  it('publica o espaço que ocupa e o devolve ao sair', async () => {
    await render({ role: 'OWNER', url: '/dashboard' });
    expect(root.style.getPropertyValue('--dock-h')).toContain('safe-area-inset-bottom');
    fixture.destroy();
    expect(root.style.getPropertyValue('--dock-h')).toBe('');
    expect(root.style.getPropertyValue('--action-bar-pb')).toBe('');
  });

  it('o botão flutuante da página vira a ação laranja, e volta quando a barra sai', async () => {
    const el = await render({ role: 'DRIVER', url: '/meu-painel/ganhos' });
    const page = TestBed.createComponent(PageWithButton);
    page.detectChanges();
    fixture.detectChanges();
    const own = page.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(own.style.display).toBe('none');
    const plus = action(el) as HTMLButtonElement;
    expect(plus.getAttribute('aria-label')).toBe('Novo ganho');
    plus.click();
    expect(page.componentInstance.clicks).toBe(1);

    page.destroy();
    fixture.detectChanges();
    expect(action(el)).toBeNull();
  });

  it('toda rota de criar do menu existe e deixa entrar quem vê o item', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const chainOf = (list: readonly Route[], target: string, base = ''): Route[] | null => {
      for (const route of list) {
        const path = [base, route.path].filter(Boolean).join('/');
        if (path === target && !route.children) return [route];
        const inner = chainOf(route.children ?? [], target, path);
        if (inner) return [route, ...inner];
      }
      return null;
    };
    const creators = NAV_ITEMS.flatMap((i) => [i, ...(i.children ?? [])]).filter((i) => i.create);
    expect(creators.length).toBeGreaterThan(8);
    for (const item of creators) {
      const { route } = item.create!;
      const chain = chainOf(routes, route.slice(1));
      expect(chain, route).not.toBeNull();
      const guards = chain!
        .flatMap((r) => [...(r.canActivate ?? []), ...(r.canActivateChild ?? [])])
        .filter(isRoleGuard) as CanActivateFn[];
      expect(item.roles?.length, item.label).toBeGreaterThan(0);
      // O motorista tem o próprio modelo (`driver-nav.ts`): `NAV_ITEMS` nunca chega nele.
      for (const role of item.roles!.filter((one) => one !== 'DRIVER')) {
        sessionStorage.setItem('token', token({ role }));
        for (const guard of guards) {
          const pass = TestBed.runInInjectionContext(() =>
            guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
          );
          expect(pass, `${route} para ${role}`).toBe(true);
        }
      }
    }
  });
});
