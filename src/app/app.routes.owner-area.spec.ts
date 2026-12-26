import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Route,
  Router,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from './app.routes';
import { NotificationService } from './services/notification.service';
import { SessionService } from './services/session.service';
import { isRoleGuard } from './services/role.guard';
import { notVehicleOwnerGuard, ownerAreaGuard } from './services/vehicle-owner.guard';
import { homeRouteForRole } from './utils/home-route';
import { companyRoleLabel } from './utils/role-labels';

// The worker is reused: a lazy import still open at the end breaks that file for the next specs.
afterAll(() => vi.dynamicImportSettled());

/**
 * A área do PROPRIETÁRIO DE VEÍCULO na árvore de rotas. Os guards são EXECUTADOS com um JWT na
 * sessão (o papel vem do token, como no `roleGuard`), nunca conferidos só por inspeção.
 */
describe('app.routes — área do proprietário (VEHICLE_OWNER)', () => {
  const encode = (payload: Record<string, unknown>): string =>
    btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const token = (role: string) => `h.${encode({ role, exp: 4_000_000_000 })}.s`;

  const ownerRoute = (): Route | undefined => routes.find((r) => r.path === 'proprietario');
  const appShell = (): Route | undefined =>
    routes.find((r) => r.path === '' && r.children !== undefined && r.canActivate !== undefined);

  const run = (guard: CanActivateFn, role: string | null, url = '/proprietario'): boolean | UrlTree => {
    if (role) sessionStorage.setItem('token', token(role));
    return TestBed.runInInjectionContext(
      () => guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot) as boolean | UrlTree,
    );
  };
  const target = (result: boolean | UrlTree): string =>
    result === true ? 'ALLOWED' : TestBed.inject(Router).serializeUrl(result as UrlTree);

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), SessionService, NotificationService],
    });
  });

  afterEach(() => sessionStorage.clear());

  it('a casa do proprietário é /proprietario e o papel se chama "Proprietário"', () => {
    expect(homeRouteForRole('VEHICLE_OWNER')).toBe('/proprietario');
    expect(homeRouteForRole('DRIVER')).toBe('/meu-painel');
    expect(homeRouteForRole('OWNER')).toBe('/dashboard');
    expect(companyRoleLabel('VEHICLE_OWNER')).toBe('Proprietário');
  });

  it('/proprietario existe fora do AppShell, com Início, Carros, Multas e Repasses sob demanda', async () => {
    const route = ownerRoute();
    expect(route, 'a rota proprietario sumiu').toBeDefined();
    expect(appShell()?.children?.some((c) => c.path === 'proprietario')).toBe(false);
    expect(route?.children?.map((c) => c.path)).toEqual(['', 'carros', 'multas', 'repasses']);
    for (const child of route?.children ?? []) {
      expect(child.component).toBeUndefined();
      expect(await (child.loadComponent as () => Promise<unknown>)()).toBeTruthy();
    }
    expect(await (route?.loadComponent as () => Promise<unknown>)()).toBeTruthy();
  });

  it('a área tem o guard de papel só de VEHICLE_OWNER', () => {
    const guards = (ownerRoute()?.canActivate ?? []).filter(isRoleGuard);
    expect(guards).toContain(ownerAreaGuard);
    expect(guards.map((g) => [...g.allowedRoles])).toEqual([['VEHICLE_OWNER']]);
  });

  it('VEHICLE_OWNER entra na área dele', () => {
    expect(run(ownerAreaGuard, 'VEHICLE_OWNER')).toBe(true);
  });

  it.each([
    ['OWNER', '/dashboard'],
    ['MANAGER', '/dashboard'],
    ['DRIVER', '/meu-painel'],
  ])('%s nunca entra: volta para %s', (role, home) => {
    expect(target(run(ownerAreaGuard, role))).toBe(home);
  });

  it('sem papel no token, a área manda ao login', () => {
    expect(target(run(ownerAreaGuard, null))).toBe('/login');
  });

  it('o shell da locadora carrega o desvio do proprietário', () => {
    expect(appShell()?.canActivate).toContain(notVehicleOwnerGuard);
  });

  it('VEHICLE_OWNER nunca abre o shell da locadora: vai para /proprietario', () => {
    for (const url of ['/dashboard', '/onboarding', '/veiculos', '/proprietarios', '/trocando-empresa']) {
      expect(target(run(notVehicleOwnerGuard, 'VEHICLE_OWNER', url))).toBe('/proprietario');
    }
  });

  it('admin da plataforma que é proprietário numa empresa abre o /admin; fora dele vai para casa', () => {
    sessionStorage.setItem(
      'token',
      `h.${encode({ role: 'VEHICLE_OWNER', system_role: 'PLATFORM_ADMIN', exp: 4_000_000_000 })}.s`,
    );
    expect(run(notVehicleOwnerGuard, null, '/admin')).toBe(true);
    expect(run(notVehicleOwnerGuard, null, '/admin/empresas?x=1')).toBe(true);
    expect(target(run(notVehicleOwnerGuard, null, '/administrar'))).toBe('/proprietario');
    expect(target(run(notVehicleOwnerGuard, null, '/dashboard'))).toBe('/proprietario');
  });

  it('proprietário que NÃO é admin da plataforma não abre o /admin', () => {
    expect(target(run(notVehicleOwnerGuard, 'VEHICLE_OWNER', '/admin'))).toBe('/proprietario');
  });

  it.each(['OWNER', 'MANAGER', 'DRIVER'])('%s segue no shell da locadora', (role) => {
    expect(run(notVehicleOwnerGuard, role, '/dashboard')).toBe(true);
  });

  it('os roleGuards da locadora também recusam o proprietário e o mandam para casa', () => {
    const shell = appShell();
    const inner = shell?.children?.find((c) => c.path === '' && c.children);
    const dashboard = inner?.children?.find((c) => c.path === 'dashboard');
    const guard = (dashboard?.canActivate ?? []).find(isRoleGuard);
    expect(guard).toBeDefined();
    expect(target(run(guard as CanActivateFn, 'VEHICLE_OWNER', '/dashboard'))).toBe('/proprietario');
  });
});
