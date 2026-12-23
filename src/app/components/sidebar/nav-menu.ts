import { Signal, computed, inject } from '@angular/core';

import { SessionService } from '../../services/session.service';
import { LayoutStore } from '../core/layouts/layout.store';
import { DRIVER_NAV_ROUTES } from './driver-nav';
import { NAV_ITEMS, NavItem, buildDriverNavItems, promoted } from './nav-items';

/** Quem está olhando o menu. É daqui que sai tudo o que decide o que ele oferece. */
export interface NavViewer {
  /** Papel do TOKEN, a mesma fonte do `roleGuard`. */
  readonly role: string | null;
  readonly platformAdmin: boolean;
}

/**
 * O FILTRO DO MENU, e o único: a coluna do computador, a gaveta e a barra de baixo do celular
 * recebem o que sai daqui. Uma regra nova de acesso (as permissões por pessoa de `/auth/me`) entra
 * em `NavViewer` e em `allows`; sem poder criar, o item perde o `create` e o botão laranja some.
 */
export function visibleNavItems(
  items: readonly NavItem[],
  viewer: NavViewer,
  { withTabs = false } = {},
): NavItem[] {
  const allows = (item: NavItem): boolean => {
    if (item.requiresPlatformAdmin && !viewer.platformAdmin) return false;
    return !item.roles || (viewer.role !== null && item.roles.includes(viewer.role));
  };
  const visible = items.filter(allows).flatMap((item): NavItem[] => {
    if (!item.children) return [item];
    const children = item.children.filter(allows);
    // Grupo com UM filho visível não é grupo: "Frota" com só "Vistorias" diria à pessoa que ela tem
    // uma frota. O filho sobe para o primeiro nível.
    if (children.length === 1) return [promoted(children[0], item.dock)];
    return children.length > 0 ? [{ ...item, children }] : [];
  });
  // `fallbackFor`: a linha só fica quando o item que ela substitui não está no menu. A folha do Menu
  // tem lugar para as duas (`withTabs`).
  if (withTabs) return visible;
  const shown = new Set(visible.map((item) => item.route).filter(Boolean));
  return visible.filter((item) => !item.fallbackFor || !shown.has(item.fallbackFor));
}

export interface NavMenu {
  /**
   * Papel que DECIDE o que o menu oferece.
   *
   * FIX-0456 — vem do TOKEN, a MESMA fonte que o `roleGuard` consulta (`services/role.guard.ts`).
   * Antes vinha de `layout.selectedTenant().role`, o espelho em `sessionStorage`: quando os dois
   * divergiam (trocar de empresa deixa o espelho com o papel da ANTERIOR até o commit), o menu
   * oferecia o que o guard recusa, e ele REDIRECIONA em vez de mostrar um erro.
   */
  readonly role: Signal<string | null>;
  /** Itens de primeiro nível que a pessoa vê, com os filhos já filtrados. */
  readonly items: Signal<NavItem[]>;
  /** Os mesmos itens mais as páginas que na coluna são só uma aba (Roadmap). */
  readonly pages: Signal<NavItem[]>;
}

/**
 * O menu da EMPRESA para quem está na sessão: o do motorista (`driver-nav.ts`) ou `NAV_ITEMS`. Cada
 * casca monta o seu (contexto de injeção), então nada sobrevive ao "Sair".
 */
export function injectNavMenu(): NavMenu {
  const layout = inject(LayoutStore);
  const session = inject(SessionService);
  const driverRoutes = inject(DRIVER_NAV_ROUTES);

  // O tenant é lido como GATILHO, não como valor: a troca o grava DEPOIS de o token novo chegar.
  // "Administração" precisa do mesmo gatilho num sinal próprio: o admin é OWNER da própria empresa
  // e também na sessão "Ver como empresa", então o papel não muda (AUDIT 2026-10-25 F2).
  const role = computed<string | null>(() => {
    layout.selectedTenant();
    return session.getCompanyRoleFromToken();
  });
  const platformAdmin = computed(() => {
    layout.selectedTenant();
    return session.isPlatformAdmin();
  });

  const visible = (withTabs: boolean) =>
    computed(() =>
      role() === 'DRIVER'
        ? visibleNavItems(buildDriverNavItems(driverRoutes), { role: 'DRIVER', platformAdmin: false })
        : visibleNavItems(NAV_ITEMS, { role: role(), platformAdmin: platformAdmin() }, { withTabs }),
    );

  return { role, items: visible(false), pages: visible(true) };
}

/** O que diz de quem é uma URL. */
export interface NavMatch {
  readonly route?: string;
  readonly exactMatch?: boolean;
  readonly activeAlso?: readonly string[];
  readonly children?: readonly NavMatch[];
}

const pathOf = (url: string): string => url.split(/[?#]/, 1)[0];

/** A página `url` é a deste item (ou de uma rota de `activeAlso`)? Grupo: a de algum filho. */
export function isNavItemActive(item: NavMatch, url: string): boolean {
  if (item.children?.some((child) => isNavItemActive(child, url))) return true;
  const path = pathOf(url);
  const covers = (route: string) => path === route || path.startsWith(`${route}/`);
  if (item.route && (item.exactMatch ? path === item.route : covers(item.route))) return true;
  return item.activeAlso?.some(covers) ?? false;
}
