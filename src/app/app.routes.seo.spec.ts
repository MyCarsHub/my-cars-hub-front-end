import { readFileSync } from 'node:fs';
import { Route } from '@angular/router';
import { describe, it, expect } from 'vitest';

import { routes } from './app.routes';
import { serverRoutes } from './app.routes.server';
import { DRIVER_LANDING_OPEN, DRIVER_LANDING_PATH } from './pages/landing/driver-landing-open';
import { driverLandingRoute } from './pages/landing/landing.routes';
import { RouteSeo } from './services/seo.service';

/**
 * Guards the indexability boundary.
 *
 * `data.seo` without `noindex` is what makes `PageTitleStrategy` emit `index, follow` + a canonical. The
 * authenticated tree lives under a route that carries `AppShell` + `authGuard`; if `seo`
 * ever leaks into it, private pages become indexable. These tests fail loudly if that
 * boundary moves, which a code review of a 900-line route file would not catch.
 */

/** Every top-level route path that is indexable, in declaration order. */
function publicPaths(): string[] {
  return routes.filter((route) => isIndexable(route)).map((route) => `/${route.path ?? ''}`);
}

function isIndexable(route: Route): boolean {
  const seo: unknown = route.data?.['seo'];
  return (
    typeof seo === 'object' &&
    seo !== null &&
    typeof (seo as RouteSeo).description === 'string' &&
    !(seo as RouteSeo).noindex
  );
}

/** Depth-first walk over the whole tree, yielding every route that declares `seo`. */
function allSeoRoutes(list: readonly Route[], prefix = ''): string[] {
  const found: string[] = [];
  for (const route of list) {
    const path = [prefix, route.path ?? ''].filter(Boolean).join('/');
    if (isIndexable(route)) {
      found.push(`/${path}`);
    }
    if (route.children) {
      found.push(...allSeoRoutes(route.children, path));
    }
  }
  return found;
}

describe('public/private SEO boundary in app.routes', () => {
  it('marks exactly the intended public routes as indexable', () => {
    expect(publicPaths().sort()).toEqual(
      [
        '/',
        '/administradora',
        ...(DRIVER_LANDING_OPEN ? [DRIVER_LANDING_PATH] : []),
        '/blog',
        '/blog/:slug',
        '/politica-de-privacidade',
        '/termos-de-uso',
      ].sort(),
    );
  });

  it('cada página pública fixa tem título e descrição próprios, canônico e endereço na Vercel, no sitemap e no llms.txt', () => {
    const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
      rewrites: { source: string; destination: string }[];
    };
    const fallback = rewrites.findIndex((rule) => rule.destination === '/index.csr.html');
    const sitemap = readFileSync('public/sitemap.xml', 'utf8');
    const llms = ['llms.txt', 'llms-full.txt'].map((f) => readFileSync(`public/${f}`, 'utf8'));
    const pages = routes.filter((route) => isIndexable(route) && !route.path?.includes(':'));
    expect(pages.length).toBeGreaterThan(4);

    for (const page of pages) {
      const path = `/${page.path ?? ''}`;
      const seo = page.data?.['seo'] as RouteSeo;
      expect(seo.canonicalPath ?? path).toBe(path);
      expect(seo.description.length, path).toBeLessThanOrEqual(160);
      // A do motorista entra nos dois arquivos no build (`scripts/generate-sitemap.mjs`).
      if (path !== DRIVER_LANDING_PATH) {
        expect(sitemap).toContain(`<loc>https://www.mycarshub.app.br${path}</loc>`);
        for (const file of llms) expect(file).toContain(`(https://www.mycarshub.app.br${path})`);
      }
      if (path === '/') continue;
      const rule = rewrites.findIndex((r) => r.source === path);
      expect(rewrites[rule]?.destination, path).toBe(`${path}/index.html`);
      expect(rule).toBeLessThan(fallback);
    }
    const unique = (values: unknown[]) => new Set(values).size === values.length;
    expect(unique(pages.map((page) => page.data?.['pageTitle']))).toBe(true);
    expect(unique(pages.map((page) => (page.data?.['seo'] as RouteSeo).description))).toBe(true);
  });

  it('never marks a route inside the authenticated AppShell tree as indexable', () => {
    const shell = routes.find((route) => route.children !== undefined && route.canActivate);
    expect(shell).toBeDefined();

    expect(allSeoRoutes(shell?.children ?? [])).toEqual([]);
  });

  it('leaves the token-bearing and auth routes without seo, so they fail closed to noindex', () => {
    for (const path of ['login', 'oauth-success', 'invite/accept', 'convite', 'convite/cadastro']) {
      const route = routes.find((r) => r.path === path);
      expect(route, `route ${path} disappeared`).toBeDefined();
      expect(isIndexable(route as Route)).toBe(false);
    }
  });

  it('prerenders only public routes and keeps the catch-all client-rendered', () => {
    const prerendered = serverRoutes
      .filter((route) => route.renderMode === 2 /* RenderMode.Prerender */)
      .map((route) => route.path);

    expect(prerendered).toEqual([
      '',
      'administradora',
      'motorista-dono',
      'blog',
      'blog/:slug',
      'politica-de-privacidade',
      'termos-de-uso',
    ]);

    const catchAll = serverRoutes.at(-1);
    expect(catchAll?.path).toBe('**');
    expect(catchAll?.renderMode).toBe(1 /* RenderMode.Client */);
  });

  /**
   * `PrerenderFallback.Server` is the @angular/ssr DEFAULT and would be a lie: the build
   * uses `outputMode: static`, so no server exists to render the miss. A post published
   * after the last deploy — or one the API could not serve at build time — must reach the
   * client shell, which is what `/blog/:slug` already does today.
   */
  it('falls back to client rendering for a blog slug that was not prerendered', () => {
    const slugRoute = serverRoutes.find((route) => route.path === 'blog/:slug');

    expect(slugRoute?.renderMode).toBe(2 /* RenderMode.Prerender */);
    expect((slugRoute as { fallback?: number }).fallback).toBe(1 /* PrerenderFallback.Client */);
    expect(typeof (slugRoute as { getPrerenderParams?: unknown }).getPrerenderParams).toBe(
      'function',
    );
  });

  /**
   * `redirectTo: 'login'` here used to soft-404 every unknown URL onto a robots-Disallowed
   * path: HTTP 200, wrong content, and a destination Google is explicitly told not to
   * crawl. The catch-all must render a real not-found page instead.
   */
  it('renders a not-found page on the catch-all instead of redirecting', () => {
    const catchAll = routes.find((route) => route.path === '**');

    expect(catchAll).toBeDefined();
    expect(catchAll?.redirectTo).toBeUndefined();
    expect(typeof catchAll?.loadComponent).toBe('function');
  });

  /**
   * No `data.seo` is what makes `SeoService` fail closed to `noindex, nofollow` with no
   * canonical — the only de-indexing signal a static build can emit for a URL that does
   * not exist, since it cannot change the HTTP status.
   */
  it('leaves the catch-all without seo, so an invalid URL fails closed to noindex', () => {
    const catchAll = routes.find((route) => route.path === '**');

    expect(isIndexable(catchAll as Route)).toBe(false);
  });

  /** The not-found page must be reachable logged out, so it cannot live inside the shell. */
  it('keeps the catch-all outside the authenticated AppShell tree', () => {
    expect(routes.at(-1)?.path).toBe('**');
    expect(routes.at(-1)?.canActivate).toBeUndefined();
  });

  it('prerenders nothing that is not also marked public in app.routes', () => {
    // Fechada, a página do motorista é pública pelo endereço e não pelo Google.
    const publicSet = new Set([...publicPaths(), DRIVER_LANDING_PATH]);
    for (const route of serverRoutes) {
      if (route.renderMode !== 2 || route.path === '**') {
        continue;
      }
      expect(publicSet.has(`/${route.path}`)).toBe(true);
    }
  });

  /** The shell answers every URL without a file of its own, and a crawler may never run it. */
  it('sends the client shell as noindex, and a post outside the build to the blog fallback', () => {
    const shell = readFileSync('src/index.html', 'utf8');
    expect(shell).toContain('<meta name="robots" content="noindex, nofollow" />');

    const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
      rewrites: { source: string; destination: string }[];
    };
    expect(rewrites.slice(-4).map((rule) => rule.destination)).toEqual([
      '/blog/index.html',
      '/blog/:slug/index.html',
      '/blog/fallback.html',
      '/index.csr.html',
    ]);
  });

  describe('a chave da página do motorista (`DRIVER_LANDING_OPEN`)', () => {
    it('fechada: fora da busca, com texto próprio, e nenhum arquivo público cita o endereço', () => {
      const route = driverLandingRoute(false);
      expect(isIndexable(route)).toBe(false);
      const seo = route.data?.['seo'] as RouteSeo;
      expect(seo.canonicalPath).toBe(DRIVER_LANDING_PATH);
      expect(seo.description).toMatch(/ganhos e gastos/);
      expect(seo.description).not.toMatch(/locadora/);
      for (const file of ['sitemap.xml', 'llms.txt', 'llms-full.txt', 'robots.txt']) {
        expect(readFileSync(`public/${file}`, 'utf8'), file).not.toContain(DRIVER_LANDING_PATH);
      }
    });

    it('aberta: indexável, com canônico próprio e descrição que cabe no Google', () => {
      expect(isIndexable(driverLandingRoute(true))).toBe(true);
      const seo = driverLandingRoute(true).data?.['seo'] as RouteSeo;
      expect(seo.canonicalPath).toBe(DRIVER_LANDING_PATH);
      expect(seo.description.length).toBeLessThanOrEqual(160);
    });

    it('a rota existe nos dois casos, preguiçosa, com o endereço na Vercel antes do geral', () => {
      const route = routes.find((r) => `/${r.path}` === DRIVER_LANDING_PATH);
      expect(typeof route?.loadComponent).toBe('function');
      expect(route?.canActivate).toBeUndefined();
      expect(isIndexable(route as Route)).toBe(DRIVER_LANDING_OPEN);

      const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
        rewrites: { source: string; destination: string }[];
      };
      const at = rewrites.findIndex((r) => r.source === DRIVER_LANDING_PATH);
      expect(rewrites[at]?.destination).toBe(`${DRIVER_LANDING_PATH}/index.html`);
      expect(at).toBeLessThan(rewrites.findIndex((r) => r.destination === '/index.csr.html'));
    });
  });
});
