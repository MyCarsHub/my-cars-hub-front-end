import { Signal, computed, inject } from '@angular/core';

import {
  NEW_INTERFACE_FEATURE,
  featuresSessionVersion,
  isFeatureListed,
} from '../../services/features-session';
import { IMPERSONATION_STATE_KEY } from '../../services/impersonation.context';
import { AccessService } from '../../services/access.service';
import { RouteAccess, admits } from '../../services/route-access';
import { inOwnSpace } from '../../services/own-space';
import { SessionService } from '../../services/session.service';
import { accessSessionVersion } from '../../services/staff-access-session';
import type { StaffPermissions } from '../../services/staff-permissions';
import { LayoutStore } from '../core/layouts/layout.store';
import { DRIVER_NAV_ROUTES } from './driver-nav';
import { NAV_ITEMS, NavItem, buildDriverNavItems, promoted } from './nav-items';
import { OWN_CAR_NAV } from './own-car-nav';

/** Quem está olhando o menu. É daqui que sai tudo o que decide o que ele oferece. */
export interface NavViewer {
  /** Papel do TOKEN, a mesma fonte do `roleGuard`. */
  readonly role: string | null;
  readonly platformAdmin: boolean;
  /** O que o dono liberou para esta pessoa da equipe (`STAFF`). Sem o conjunto, nada. */
  readonly permissions?: StaffPermissions;
  /** Recursos em liberação que esta pessoa vê. Sem a lista, nenhum. */
  readonly features?: { includes(feature: string): boolean };
}

/**
 * O FILTRO DO MENU, e o único: a coluna do computador, a gaveta e a barra de baixo do celular
 * recebem o que sai daqui. Quem responde é `admits`, a mesma regra do guard da rota; sem poder criar,
 * o item perde o `create` e o botão laranja some.
 */
export function visibleNavItems(
  items: readonly NavItem[],
  viewer: NavViewer,
  { withTabs = false } = {},
): NavItem[] {
  const opens = (access: RouteAccess): boolean =>
    admits(access, viewer.role, viewer.permissions ?? {});
  const allows = (item: NavItem): boolean => {
    if (item.requiresPlatformAdmin && !viewer.platformAdmin) return false;
    if (item.feature && !viewer.features?.includes(item.feature)) return false;
    return !item.access || opens(item.access);
  };
  const withoutForbiddenCreate = (item: NavItem): NavItem =>
    item.create?.access && !opens(item.create.access) ? { ...item, create: undefined } : item;
  const visible = items.filter(allows).flatMap((item): NavItem[] => {
    if (!item.children) return [withoutForbiddenCreate(item)];
    const children = item.children.filter(allows).map(withoutForbiddenCreate);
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
  /** O motorista está no espaço DELE (carro próprio), e não no de uma locadora? */
  readonly ownSpace: Signal<boolean>;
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
  const access = inject(AccessService);

  // O tenant é lido como GATILHO, não como valor: a troca o grava DEPOIS de o token novo chegar.
  // "Administração" precisa do mesmo gatilho num sinal próprio: o admin é OWNER da própria empresa
  // e também na sessão "Ver como empresa", então o papel não muda (AUDIT 2026-10-25 F2).
  // `accessSessionVersion`: o dono mudou o acesso e o token foi renovado, sem trocar de empresa.
  const role = computed<string | null>(() => {
    layout.selectedTenant();
    accessSessionVersion();
    return session.getCompanyRoleFromToken();
  });
  const ownSpace = computed(() => {
    layout.selectedTenant();
    accessSessionVersion();
    return role() === 'DRIVER' && inOwnSpace(session);
  });
  const permissions = computed(() => {
    layout.selectedTenant();
    return access.permissions();
  });
  const platformAdmin = computed(() => {
    layout.selectedTenant();
    return session.isPlatformAdmin();
  });

  // A mesma regra de `rental-invoices-gate.ts`, lida da sessão crua: o serviço das chaves não entra
  // no bundle inicial. Na sessão de suporte nenhum recurso em liberação aparece.
  const features = computed(() => {
    featuresSessionVersion();
    layout.selectedTenant();
    const raw = session.getItem('features');
    const open =
      !session.getItem(IMPERSONATION_STATE_KEY) && isFeatureListed(raw, NEW_INTERFACE_FEATURE);
    return { includes: (feature: string) => open && isFeatureListed(raw, feature) };
  });

  const visible = (withTabs: boolean) =>
    computed(() =>
      role() === 'DRIVER'
        ? visibleNavItems(ownSpace() ? OWN_CAR_NAV : buildDriverNavItems(driverRoutes), {
            role: 'DRIVER',
            platformAdmin: false,
          })
        : visibleNavItems(
            NAV_ITEMS,
            {
              role: role(),
              platformAdmin: platformAdmin(),
              permissions: permissions(),
              features: features(),
            },
            { withTabs },
          ),
    );

  return { role, ownSpace, items: visible(false), pages: visible(true) };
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
