import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Route } from '@angular/router';
import { routes } from '../../../app.routes';
import { AppShell } from '../../../components/core/layouts/app-shell';
import { AdminCapabilityCode } from '../../../types/admin-roles.types';
import {
  ADMIN_MENU,
  adminMenuItemForUrl,
  buildAdminNavItems,
  isAdminAreaUrl,
  visibleAdminMenu,
} from './admin-menu';

// The worker is reused: a lazy import still open at the end breaks that file for the next specs.
afterAll(() => vi.dynamicImportSettled());

/** Acha a rota `admin` e a cadeia de rotas acima dela. */
function findAdmin(list: Route[], above: Route[]): { admin: Route; ancestors: Route[] } | null {
  for (const r of list) {
    if (r.path === 'admin' && r.children) return { admin: r, ancestors: above };
    if (r.children) {
      const found = findAdmin(r.children, [...above, r]);
      if (found) return found;
    }
  }
  return null;
}

/** O AppShell é carregado sob demanda (`loadComponent`): resolve o componente de verdade. */
async function componentOf(route: Route): Promise<unknown> {
  return route.component ?? (await route.loadComponent?.());
}

const found = findAdmin(routes, [])!;
const adminPaths = found.admin.children!.map((c) => c.path ?? '');

describe('Menu da administração — tabela de rotas', () => {
  it('as rotas de /admin ficam debaixo do AppShell (a casca que troca o menu)', async () => {
    const above = await Promise.all(found.ancestors.map(componentOf));
    expect(above).toContain(AppShell);
    expect(adminPaths.length).toBeGreaterThan(10);
  });

  it('toda rota de /admin tem um item de menu dono, feedback inclusive', () => {
    for (const path of adminPaths) {
      const url = '/admin' + (path ? '/' + path.replace(/:[^/]+/g, 'x') : '');
      expect(isAdminAreaUrl(url), url).toBe(true);
      expect(adminMenuItemForUrl(url), url).not.toBeNull();
    }
    expect(adminMenuItemForUrl('/admin/feedback')?.id).toBe('feedback');
    expect(adminMenuItemForUrl('/admin/users/abc')?.id).toBe('users');
    expect(adminMenuItemForUrl('/admin/companies?segmento=TRIAL_STALLED')?.id).toBe('companies');
    expect(adminMenuItemForUrl('/admin/blog/novo')?.id).toBe('blog');
    expect(adminMenuItemForUrl('/admin')?.id).toBe('home');
  });

  it('o endereço antigo de "Converter testes" só redireciona para a pílula "Teste parado"', () => {
    const old = found.admin.children!.find((c) => c.path === 'companies/converter-testes');
    expect(old?.redirectTo).toBe('/admin/companies?segmento=TRIAL_STALLED');
    expect(old?.loadComponent).toBeUndefined();
    const order = adminPaths.indexOf('companies/converter-testes');
    expect(order).toBeGreaterThanOrEqual(0);
    expect(order).toBeLessThan(adminPaths.indexOf('companies/:id'));
  });

  it('todo item de menu aponta para uma rota que existe', () => {
    for (const item of ADMIN_MENU.flatMap((g) => g.items)) {
      expect(adminPaths, item.route).toContain(item.route.replace(/^\/admin\/?/, ''));
    }
  });

  it('os grupos seguem o protótipo', () => {
    expect(ADMIN_MENU.map((g) => g.label)).toEqual([
      'GERAL',
      'PESSOAS',
      'DINHEIRO',
      'OPERAÇÃO',
      'SEGURANÇA',
    ]);
  });

  it('isAdminAreaUrl não confunde prefixos', () => {
    expect(isAdminAreaUrl('/admin?x=1')).toBe(true);
    expect(isAdminAreaUrl('/administrativo')).toBe(false);
    expect(isAdminAreaUrl('/dashboard')).toBe(false);
  });
});

describe('Menu da administração — capacidades', () => {
  const ids = (can: (c: AdminCapabilityCode) => boolean) =>
    visibleAdminMenu(can).flatMap((g) => g.items.map((i) => i.id));

  it('Leitura (só "ver") enxerga apenas itens de leitura', () => {
    const visible = ids((c) => c === 'ver');
    expect(visible).toEqual([
      'home', 'users', 'companies', 'partners', 'charges', 'billing', 'extras', 'service-invoices', 'coupons', 'costs', 'fines-pricing', 'support',
      'notifications', 'audit',
    ]);
    expect(visible).not.toContain('admins');
    expect(visible).not.toContain('blog');
    expect(visible).not.toContain('feedback');
  });

  it('o Dono enxerga tudo e sem resposta do servidor nada aparece', () => {
    expect(ids(() => true)).toHaveLength(ADMIN_MENU.flatMap((g) => g.items).length);
    expect(visibleAdminMenu(() => false)).toEqual([]);
  });

  it('grupo sem item visível some', () => {
    expect(visibleAdminMenu((c) => c === 'blog').map((g) => g.label)).toEqual(['OPERAÇÃO']);
  });
});

describe('Menu da administração — sem páginas de empresa', () => {
  it('todo destino é /admin e nenhum é tela de empresa; "Ver como" não é item', () => {
    const items = ADMIN_MENU.flatMap((g) => g.items);
    for (const i of items) expect(i.route).toMatch(/^\/admin(\/|$)/);
    const tenant = ['/dashboard', '/alugueis', '/veiculos', '/manutencoes', '/billing', '/perfil'];
    for (const t of tenant) expect(items.map((i) => i.route)).not.toContain(t);
    expect(items.map((i) => i.capability)).not.toContain('ver_como');
    expect(items.map((i) => i.label.toLowerCase()).join(' ')).not.toContain('ver como');
  });
});

describe('Menu da administração — modelo da sidebar (FIX-0864)', () => {
  const all = () => visibleAdminMenu(() => true);

  it('Dinheiro e Operação são grupos; o resto sobe solto, na ordem do protótipo', () => {
    const items = buildAdminNavItems(all());
    expect(items.map((i) => i.label)).toEqual([
      'Visão geral',
      'Usuários',
      'Empresas',
      'Parceiros',
      'Administradores',
      'Dinheiro',
      'Operação',
      'Auditoria',
    ]);
    const dinheiro = items.find((i) => i.label === 'Dinheiro')!;
    expect(dinheiro.children!.map((c) => c.label)).toEqual([
      'Cobranças',
      'Assinaturas',
      'Extras de uso',
      'Notas fiscais',
      'Cupons',
      'Custos',
      'Preço de multas',
    ]);
    expect(dinheiro.route).toBeUndefined();
    const operacao = items.find((i) => i.label === 'Operação')!;
    expect(operacao.children!.map((c) => c.label)).toEqual([
      'Suporte',
      'Feedback',
      'Notificações',
      'Blog',
      'Novidades',
    ]);
  });

  it('só Visão geral é exato; ícones no molde de 20px da sidebar de empresa', () => {
    const items = buildAdminNavItems(all());
    expect(items.filter((i) => i.exactMatch).map((i) => i.label)).toEqual(['Visão geral']);
    for (const i of items) expect(i.icon).toContain('width="20"');
  });

  it('capacidade tira o item e o grupo vazio; grupo com um item vira item', () => {
    const only = (...codes: AdminCapabilityCode[]) =>
      buildAdminNavItems(visibleAdminMenu((c) => codes.includes(c)));
    expect(only().length).toBe(0);
    const reader = only('ver');
    expect(reader.find((i) => i.label === 'Administradores')).toBeUndefined();
    expect(reader.find((i) => i.label === 'Operação')!.children!.map((c) => c.label)).toEqual([
      'Suporte',
      'Notificações',
    ]);
    const operacao = ADMIN_MENU.find((g) => g.label === 'OPERAÇÃO')!;
    const single = buildAdminNavItems([{ ...operacao, items: operacao.items.slice(0, 1) }]);
    expect(single.length).toBe(1);
    expect(single[0].children).toBeUndefined();
  });

  it('nenhum item aponta para fora de /admin', () => {
    const flat = buildAdminNavItems(all()).flatMap((i) => i.children ?? [i]);
    for (const i of flat) expect(i.route, i.label).toMatch(/^\/admin(\/|$)/);
  });
});
