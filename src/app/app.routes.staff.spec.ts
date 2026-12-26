import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Route,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { routes } from './app.routes';
import { NavItem } from './components/sidebar/nav-items';
import { injectNavMenu } from './components/sidebar/nav-menu';
import { NotificationService } from './services/notification.service';
import { isRoleGuard } from './services/role.guard';
import { PermissionSet, STAFF_SETS, jwt, signInStaff } from './services/staff-access.testing';

/**
 * FEAT-0760 — what a person of the team (`STAFF`) opens and what the menu offers, with the REAL guards
 * and the REAL menu. Permissions are data of the person: every expectation below follows from the set.
 */

/** Every address of the company area, one per page. */
const PAGES = [
  '/dashboard',
  '/meu-painel',
  '/alertas',
  '/novidades',
  '/veiculos',
  '/veiculos/novo',
  '/veiculos/v1',
  '/veiculos/v1/multas/lista',
  '/veiculos/v1/gerencia/manutencoes',
  '/veiculos/v1/gerencia/financiamentos',
  '/veiculos/v1/gerencia/reembolsos',
  '/veiculos/v1/gerencia/seguros',
  '/veiculos/v1/inventario',
  '/veiculos/v1/documentos',
  '/veiculos/v1/ipva',
  '/veiculos/v1/retorno',
  '/veiculos/v1/pendencias',
  '/veiculos/v1/multas',
  '/veiculos/v1/editar',
  '/motoristas',
  '/motoristas/novo',
  '/motoristas/d1',
  '/motoristas/d1/editar',
  '/alugueis',
  '/alugueis/novo',
  '/alugueis/r1',
  '/alugueis/r1/editar',
  '/manutencoes',
  '/manutencoes/novo',
  '/manutencoes/m1',
  '/manutencoes/m1/editar',
  '/vistorias',
  '/vistorias/nova',
  '/vistorias/i1/captura',
  '/vistorias/i1',
  '/anotacoes',
  '/proprietarios',
  '/proprietarios/repasses',
  '/proprietarios/novo',
  '/proprietarios/o1',
  '/proprietarios/o1/editar',
  '/proprietarios/o1/repasse',
  '/multas',
  '/multas/novo',
  '/multas/f1',
  '/multas/f1/editar',
  '/sinistros',
  '/sinistros/novo',
  '/sinistros/s1',
  '/sinistros/s1/editar',
  '/financiamentos',
  '/financiamentos/x1',
  '/seguros',
  '/seguros/x1/editar',
  '/seguros/x1',
  '/ipva',
  '/gastos',
  '/gastos/novo',
  '/gastos/g1',
  '/gastos/g1/editar',
  '/ajustes',
  '/ajustes/novo',
  '/ajustes/a1',
  '/notas-do-aluguel',
  '/relatorios',
  '/configuracoes',
  '/configuracoes/integracoes',
  '/configuracoes/integracoes/asaas',
  '/configuracoes/integracoes/buscador-de-multas',
  '/configuracoes/contato',
  '/configuracoes/inventario',
  '/configuracoes/contratos',
  '/configuracoes/membros',
  '/billing',
  '/billing/success',
  '/adicionar-locadora',
  '/perfil',
  '/suporte',
  '/roadmap',
] as const;

/** Never given by invite, whatever the set. */
const NEVER = [
  '/meu-painel',
  '/configuracoes',
  '/configuracoes/integracoes',
  '/configuracoes/integracoes/asaas',
  '/configuracoes/integracoes/buscador-de-multas',
  '/configuracoes/contato',
  '/configuracoes/inventario',
  '/configuracoes/contratos',
  '/configuracoes/membros',
  '/billing',
  '/billing/success',
  '/adicionar-locadora',
];

/** What each set refuses besides `NEVER`. Everything else in `PAGES` opens. */
const REFUSED: Record<keyof typeof STAFF_SETS, readonly string[]> = {
  Financeiro: [
    '/veiculos/novo',
    '/veiculos/v1/editar',
    '/motoristas/novo',
    '/motoristas/d1/editar',
    '/alugueis/novo',
    '/alugueis/r1/editar',
    '/manutencoes/novo',
    '/vistorias/nova',
    '/vistorias/i1/captura',
    '/sinistros/novo',
  ],
  Administrativo: [
    '/proprietarios/novo',
    '/proprietarios/o1/editar',
    '/seguros/x1/editar',
    '/gastos/novo',
    '/gastos/g1/editar',
    '/ajustes/novo',
  ],
  Oficina: [
    '/dashboard',
    '/veiculos/novo',
    '/veiculos/v1/gerencia/financiamentos',
    '/veiculos/v1/gerencia/reembolsos',
    '/veiculos/v1/gerencia/seguros',
    '/veiculos/v1/ipva',
    '/veiculos/v1/retorno',
    '/veiculos/v1/pendencias',
    '/veiculos/v1/editar',
    '/motoristas/novo',
    '/motoristas/d1/editar',
    '/alugueis/novo',
    '/alugueis/r1/editar',
    '/anotacoes',
    '/proprietarios',
    '/proprietarios/repasses',
    '/proprietarios/novo',
    '/proprietarios/o1',
    '/proprietarios/o1/editar',
    '/proprietarios/o1/repasse',
    '/multas/novo',
    '/multas/f1/editar',
    '/financiamentos',
    '/financiamentos/x1',
    '/seguros',
    '/seguros/x1/editar',
    '/seguros/x1',
    '/ipva',
    '/gastos',
    '/gastos/novo',
    '/gastos/g1',
    '/gastos/g1/editar',
    '/ajustes',
    '/ajustes/novo',
    '/ajustes/a1',
    '/notas-do-aluguel',
    '/relatorios',
  ],
  'Sem nada': PAGES.filter(
    (page) => !['/novidades', '/perfil', '/suporte', '/roadmap'].includes(page),
  ),
};

/** The chain of routes that an address goes through, as the router matches it. */
function chainOf(list: readonly Route[], segments: readonly string[]): Route[] | null {
  for (const route of list) {
    const own = (route.path ?? '').split('/').filter(Boolean);
    if (route.canMatch || own.includes('**') || own.length > segments.length) continue;
    if (!own.every((part, i) => part.startsWith(':') || part === segments[i])) continue;
    const rest = segments.slice(own.length);
    if (rest.length === 0 && !route.children) return [route];
    const inner = chainOf(route.children ?? [], rest);
    if (inner) return [route, ...inner];
    if (rest.length === 0 && route.canActivate) return [route];
  }
  return null;
}

const flat = (items: readonly NavItem[]): NavItem[] =>
  items.flatMap((item) => [item, ...flat(item.children ?? [])]);

describe('the team (STAFF): routes and menu follow the permissions of the person', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });
  afterEach(() => sessionStorage.clear());

  function roleGuardsOf(url: string): CanActivateFn[] {
    const chain = chainOf(routes, url.split('/').filter(Boolean));
    expect(chain, `${url} is not in the route tree`).not.toBeNull();
    return chain!.flatMap((route) => route.canActivate ?? []).filter(isRoleGuard);
  }

  /** `true`, or the address the guard sends the person to. */
  function visit(url: string): true | string {
    for (const guard of roleGuardsOf(url)) {
      const result = TestBed.runInInjectionContext(() =>
        guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
      ) as boolean | UrlTree;
      if (result !== true) return TestBed.inject(Router).serializeUrl(result as UrlTree);
    }
    return true;
  }

  const menu = (): NavItem[] =>
    TestBed.runInInjectionContext(() => flat(injectNavMenu().pages())).filter((i) => i.route);

  describe.each(Object.entries(STAFF_SETS) as [keyof typeof STAFF_SETS, PermissionSet][])(
    '%s',
    (name, permissions) => {
      beforeEach(() => signInStaff(permissions, { name }));

      it('opens exactly the pages of the set', () => {
        const refused = new Set([...NEVER, ...REFUSED[name]]);
        expect(PAGES.filter((page) => visit(page) !== true)).toEqual(
          PAGES.filter((page) => refused.has(page)),
        );
      });

      it('the menu offers every page that opens and none that refuses, and so does the create button', () => {
        const items = menu();
        for (const item of items) {
          expect(visit(item.route!), `menu offers ${item.route}`).toBe(true);
          if (item.create) expect(visit(item.create.route), `+ of ${item.route}`).toBe(true);
        }
        const offered = items.map((item) => item.route);
        const listed = [
          '/dashboard',
          '/alugueis',
          '/anotacoes',
          '/veiculos',
          '/proprietarios',
          '/manutencoes',
          '/vistorias',
          '/multas',
          '/sinistros',
          '/motoristas',
          '/gastos',
          '/ajustes',
          '/relatorios',
          '/financiamentos',
          '/seguros',
          '/ipva',
          '/novidades',
          '/suporte',
        ];
        expect(listed.filter((url) => visit(url) === true && !offered.includes(url))).toEqual([]);
      });
    },
  );

  it.each([
    ['Financeiro', '/dashboard'],
    ['Administrativo', '/dashboard'],
    ['Oficina', '/alugueis'],
    ['Sem nada', '/inicio'],
  ] as const)('%s starts on %s', (name, home) => {
    signInStaff(STAFF_SETS[name], { name });
    expect(visit('/billing')).toBe(home);
  });

  it('starts on the first area of the menu that the set shows', () => {
    signInStaff({ NOTES: 'VIEW', FINES: 'VIEW' });
    expect(visit('/dashboard')).toBe('/anotacoes');
    signInStaff({ FINES: 'VIEW' });
    expect(visit('/dashboard')).toBe('/multas');
  });

  it('access that was not read opens nothing, never everything', () => {
    signInStaff(null);
    expect(PAGES.filter((page) => visit(page) === true)).toEqual([
      '/novidades',
      '/perfil',
      '/suporte',
      '/roadmap',
    ]);
  });

  it('access read for another company does not count in this one', () => {
    signInStaff(STAFF_SETS.Financeiro, { companyId: 'company-a' });
    sessionStorage.setItem('token', jwt({ sub: 'user-1', role: 'STAFF', companyId: 'company-b' }));
    expect(visit('/gastos')).toBe('/inicio');
  });

  it('an unknown key, an unknown level and a level of the wrong kind open nothing', () => {
    signInStaff({
      EVERYTHING: 'MANAGE',
      EXPENSES: 'ADMIN',
      CHARGES: 'ON',
      NOTES: true,
      DRIVERS: 'manage',
    });
    for (const page of ['/gastos', '/ajustes', '/anotacoes', '/motoristas', '/dashboard']) {
      expect(visit(page), page).toBe('/inicio');
    }
  });

  it('who only sees maintenances and changes costs corrects one, and creates none', () => {
    signInStaff({ MAINTENANCE: 'VIEW', INSPECTIONS: 'VIEW', EXPENSES: 'VIEW' });
    expect(visit('/manutencoes/m1/editar')).not.toBe(true);
    signInStaff({ MAINTENANCE: 'VIEW', INSPECTIONS: 'VIEW', EXPENSES: 'MANAGE' });
    expect(visit('/manutencoes/m1/editar')).toBe(true);
    expect(visit('/sinistros/s1/editar')).toBe(true);
    expect(visit('/manutencoes/novo')).not.toBe(true);
  });

  it('an invented role goes to the safe page from anywhere, and its menu has no company page', () => {
    sessionStorage.setItem('token', jwt({ role: 'AUDITOR', companyId: 'c1' }));
    expect(visit('/dashboard')).toBe('/inicio');
    expect(visit('/veiculos')).toBe('/inicio');
    expect(menu().map((item) => item.route)).toEqual(['/roadmap', '/perfil']);
  });

  it('says why, with the sentence of the server, once', () => {
    signInStaff(STAFF_SETS.Oficina);
    visit('/gastos');
    visit('/gastos/novo');
    expect(
      TestBed.inject(NotificationService)
        .notifications()
        .map((n) => n.message),
    ).toEqual(['Seu acesso não permite isso. Fale com o dono da empresa.']);
  });

  it('is silent on /dashboard: it is where the app sends everybody first', () => {
    signInStaff(STAFF_SETS.Oficina);
    expect(visit('/dashboard')).toBe('/alugueis');
    expect(TestBed.inject(NotificationService).notifications()).toEqual([]);
  });
});
