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
import { signInDriver } from './services/own-space.testing';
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
