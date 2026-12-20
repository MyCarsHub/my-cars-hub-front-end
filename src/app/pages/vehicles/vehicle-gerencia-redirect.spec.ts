import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it } from 'vitest';

import { routes } from '../../app.routes';
import { vehicleLegacyQueryGuard } from './vehicle-legacy-links';

@Component({ template: '' })
class Stub {}

function findVeiculos(tree: readonly Route[]): Route | undefined {
  for (const route of tree) {
    if (route.path === 'veiculos') return route;
    const found = route.children ? findVeiculos(route.children) : undefined;
    if (found) return found;
  }
  return undefined;
}

/**
 * Lê a árvore REAL: o que este arquivo trava é a configuração de `app.routes.ts`. Os
 * componentes e os guardas de papel saem, para a navegação não depender de sessão; o guarda
 * dos links antigos (`?aba=`, `?ipva=`) fica, porque é ele o desvio que se testa aqui.
 */
function realVehicleRoutes(): Route[] {
  const children = findVeiculos(routes)?.children ?? [];
  return [
    {
      path: 'veiculos',
      children: children.map(({ path, pathMatch, redirectTo, canActivate }) => {
        if (redirectTo) return { path, pathMatch, redirectTo };
        const legacy = canActivate?.filter((g) => g === vehicleLegacyQueryGuard) ?? [];
        return { path, pathMatch, component: Stub, canActivate: legacy };
      }),
    },
  ];
}

/** FEAT-0701: sem abas, os links antigos da gerência abrem a página ou a sub-página certa. */
describe('caminhos antigos da gerência', () => {
  async function go(url: string): Promise<string> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter(realVehicleRoutes())] });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    return TestBed.inject(Router).url;
  }

  it.each([
    ['/veiculos/abc/gerencia', '/veiculos/abc'],
    ['/veiculos/abc/gerencia?origem=email', '/veiculos/abc?origem=email'],
    ['/veiculos/abc/gerencia?ipva=2025', '/veiculos/abc/ipva?ipva=2025'],
    ['/veiculos/abc?aba=gerencia', '/veiculos/abc'],
    ['/veiculos/abc?aba=gerencia&origem=email', '/veiculos/abc?origem=email'],
    ['/veiculos/abc?aba=gerencia&ipva=2025', '/veiculos/abc/ipva?ipva=2025'],
    ['/veiculos/abc?ipva=2025', '/veiculos/abc/ipva?ipva=2025'],
    ['/veiculos/abc?ipva=25', '/veiculos/abc'],
    ['/veiculos/abc/gerencia/multas', '/veiculos/abc/multas'],
    ['/veiculos/abc/gerencia/multas?origem=sino', '/veiculos/abc/multas?origem=sino'],
  ])('%s abre %s', async (from, to) => {
    expect(await go(from)).toBe(to);
  });

  it.each(['/veiculos/abc', '/veiculos/abc?origem=email', '/veiculos/abc/ipva?ipva=2025'])(
    '%s não é desviado',
    async (url) => {
      expect(await go(url)).toBe(url);
    },
  );

  it.each(['manutencoes', 'financiamentos', 'seguros', 'reembolsos'])(
    '/veiculos/:id/gerencia/%s ainda não tem casa nova: continua sendo a própria página',
    async (page) => {
      expect(await go(`/veiculos/abc/gerencia/${page}`)).toBe(`/veiculos/abc/gerencia/${page}`);
    },
  );

  it('a lista completa de multas do carro mora em /veiculos/:id/multas/lista', async () => {
    expect(await go('/veiculos/abc/multas/lista')).toBe('/veiculos/abc/multas/lista');
  });
});
