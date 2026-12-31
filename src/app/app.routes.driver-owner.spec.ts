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
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { routes } from './app.routes';
import { NotificationService } from './services/notification.service';
import { ownSpaceGuard } from './services/own-space';
import { signInDriver } from './services/own-space.testing';
import { isRoleGuard } from './services/role.guard';
import { SessionService } from './services/session.service';

/**
 * The pages of the driver with his own car, in the real route tree. The guards of each one are
 * RUN with a session, one after the other: without the one of the own space, the driver invited by
 * a rental company gets in, and this spec turns red.
 */
describe('app.routes: pages of the driver with his own car', () => {
  const PAGES = ['meu-carro', 'minhas-multas', 'meu-plano'] as const;

  function everyRoute(tree: Route[]): Route[] {
    return tree.flatMap((route) => [route, ...everyRoute(route.children ?? [])]);
  }
  const page = (path: string): Route => {
    const found = everyRoute(routes).filter((route) => route.path === path);
    expect(found, `/${path} is once in the tree`).toHaveLength(1);
    return found[0];
  };

  /** Where he ends up: the page itself, or the address the guards send him to. */
  function visit(path: string): string {
    const guards = (page(path).canActivate ?? []) as CanActivateFn[];
    for (const guard of guards) {
      const answer = TestBed.runInInjectionContext(() =>
        guard({} as ActivatedRouteSnapshot, { url: `/${path}` } as RouterStateSnapshot),
      ) as boolean | UrlTree;
      if (answer !== true) {
        return answer === false ? 'refused' : TestBed.inject(Router).serializeUrl(answer);
      }
    }
    return `/${path}`;
  }

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => sessionStorage.clear());

  it.each(PAGES)('/%s: the driver with his own car gets in', (path) => {
    signInDriver(TestBed.inject(SessionService), { kind: 'PERSONAL' });
    expect(visit(path)).toBe(`/${path}`);
  });

  it.each(PAGES)('/%s: the driver invited by a rental company goes to his panel', (path) => {
    signInDriver(TestBed.inject(SessionService), { kind: 'RENTAL' });
    expect(visit(path)).toBe('/meu-painel');
  });

  it.each(PAGES)('/%s: a driver whose space has no kind is treated as invited', (path) => {
    signInDriver(TestBed.inject(SessionService));
    expect(visit(path)).toBe('/meu-painel');
  });

  it.each(PAGES)('/%s: who runs a rental company stays out', (path) => {
    for (const role of ['OWNER', 'MANAGER']) {
      signInDriver(TestBed.inject(SessionService), { kind: 'RENTAL', role });
      expect(visit(path), role).toBe('/dashboard');
    }
  });

  it('nobody signed in: no page opens', () => {
    for (const path of PAGES) expect(visit(path)).not.toBe(`/${path}`);
  });
});

/**
 * Every page that some driver opens, by the kind of space he is in. The tree is walked and the guards
 * of the whole chain are RUN: a new page of a driver enters one of the lists below, or this turns red.
 */
describe('app.routes: the kind of space of the driver decides, in both directions', () => {
  const BOTH = [
    '/meu-painel',
    '/meu-painel/custos',
    '/meu-painel/ganhos',
    '/meu-painel/metas',
    '/novidades',
    '/suporte',
  ];
  const OWN_CAR = [
    '/meu-carro',
    '/meu-carro/editar',
    '/meu-carro/novo',
    '/meu-plano',
    '/minhas-multas',
    '/minhas-multas/:id/editar',
    '/minhas-multas/nova',
  ];
  const RENTED_CAR = [
    '/alugueis',
    '/alugueis/:id',
    '/vistorias',
    '/vistorias/:id',
    '/vistorias/:id/captura',
    '/vistorias/nova',
  ];

  type Chain = readonly CanActivateFn[];
  const decides = (guard: unknown): guard is CanActivateFn =>
    isRoleGuard(guard) || guard === ownSpaceGuard;

  function pages(tree: readonly Route[], above = '', chain: Chain = []): [string, Chain][] {
    return tree.flatMap((route) => {
      const path = route.path ? `${above}/${route.path}` : above;
      const guards = [...chain, ...(route.canActivate ?? []).filter(decides)];
      const own: [string, Chain][] =
        route.loadComponent && !route.children && guards.length ? [[path, guards]] : [];
      return [...own, ...pages(route.children ?? [], path, guards)];
    });
  }

  function opened(kind: 'RENTAL' | 'PERSONAL' | undefined): string[] {
    signInDriver(TestBed.inject(SessionService), { kind });
    const open = pages(routes).filter(([path, guards]) =>
      guards.every(
        (guard) =>
          TestBed.runInInjectionContext(() =>
            guard({} as ActivatedRouteSnapshot, { url: path } as RouterStateSnapshot),
          ) === true,
      ),
    );
    return [...new Set(open.map(([path]) => path))].sort();
  }

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => sessionStorage.clear());

  it('in his own space: his car, and neither rentals nor inspections', () => {
    expect(opened('PERSONAL')).toEqual([...BOTH, ...OWN_CAR].sort());
  });

  it.each(['RENTAL', undefined] as const)('invited (kind %s): the rental, and no own-car page', (kind) => {
    expect(opened(kind)).toEqual([...BOTH, ...RENTED_CAR].sort());
  });

  it('who types the address goes to his panel and is told once why', () => {
    signInDriver(TestBed.inject(SessionService), { kind: 'PERSONAL' });
    const [, guards] = pages(routes).find(([path]) => path === '/alugueis')!;
    const answer = TestBed.runInInjectionContext(() =>
      guards[0]({} as ActivatedRouteSnapshot, { url: '/alugueis' } as RouterStateSnapshot),
    ) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(answer)).toBe('/meu-painel');
    expect(TestBed.inject(NotificationService).notifications()).toHaveLength(1);
  });
});
