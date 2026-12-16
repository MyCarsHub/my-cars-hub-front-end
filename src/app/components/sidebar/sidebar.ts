import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  untracked,
  viewChild,
  type Type,
} from '@angular/core';
import { DOCUMENT, NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { animate, state, style, transition, trigger } from '@angular/animations';
import { filter, map, startWith } from 'rxjs';
import { signal } from '@angular/core';
import { LayoutStore, Tenant } from '../core/layouts/layout.store';
import { SessionService } from '../../services/session.service';
import { TOUR_ANCHORS } from '../tour/tour.types';
import { CompanySwitcher } from './company-switcher';
import { companyRoleLabel } from '../../utils/role-labels';
import {
  DRIVER_NAV,
  DRIVER_NAV_ROUTES,
  DriverNavEntry,
  DriverNavIcon,
  DriverNavRoutes,
} from './driver-nav';
import { SIDEBAR_WIDTH_COLLAPSED, SIDEBAR_WIDTH_EXPANDED } from './sidebar-width';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { NewsUnreadBadgeStore } from '../../services/news-unread-badge.store';
import { ClickOutsideDirective } from '../../utils/directives/click-outside.directive';
import { AuthService } from '../../services/auth.service';
import {
  COMPANY_ACHIEVEMENTS_FEATURE,
  featuresSessionVersion,
  isFeatureListed,
} from '../../services/features-session';

export interface NavItem {
  route?: string;
  label: string;
  icon: string;
  roles?: string[];
  requiresPlatformAdmin?: boolean;
  pinBottom?: boolean;
  children?: NavItem[];
  exactMatch?: boolean;
  /**
   * Âncora do tour guiado, emitida como `data-tour` no template. Só os itens que
   * algum passo destaca precisam de uma — ver `components/tour/tour.types.ts`.
   * Deliberadamente um atributo próprio, e não `aria-label`: o rótulo é copy e
   * muda; a âncora é contrato.
   */
  tourKey?: string;
  /** Grupo que nasce aberto antes de qualquer clique (menu do motorista: Financeiro). */
  defaultOpen?: boolean;
  /** Contador ao lado do rótulo. `news` = quantas novidades não lidas (some em zero). */
  badge?: 'news';
  /**
   * Outras rotas que acendem o item. Novidades acende também em `/roadmap`: o Roadmap virou
   * uma aba dentro de Novidades (menu novo, 13/11), com a URL de sempre.
   */
  activeAlso?: readonly string[];
  /**
   * O item só aparece quando NÃO aparece o item desta rota. O Roadmap é aba de Novidades para
   * quem lê Novidades; quem não lê (sem papel de empresa) continua tendo a linha Roadmap.
   */
  fallbackFor?: string;
  /**
   * Item da CONTA (Perfil, Suporte): mora no menu de três pontos do bloco do usuário, no pé
   * (rodapé V2 do canvas), e não como linha. Só vale com `pinBottom`.
   */
  account?: boolean;
}

/** Cartão do topo no lugar do seletor de empresa (a área de administração mostra a PESSOA). */
export interface SidebarHeaderCard {
  initial: string;
  name: string;
  /** Linha sob o nome (papel). */
  subtitle: string;
}

const ICON_ADMIN = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`;
const ICON_DASHBOARD = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;
const ICON_ALERTS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`;
const ICON_RENTALS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>`;
const ICON_VEHICLES = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2"/><circle cx="6.5" cy="16.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/></svg>`;
/** Chave: o dono do carro, que a locadora administra (Proprietários, 11/12). */
const ICON_OWNERS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>`;
const ICON_MAINT = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`;
/*
 * Câmera fotográfica, e o motivo é o que a tela FAZ: uma vistoria é uma
 * sessão de fotos — 14 ângulos obrigatórios. Até hoje Vistorias usava o
 * `ICON_MAINT`, literalmente a mesma constante de Manutenções, e o menu dizia
 * que as duas eram a mesma coisa.
 *
 * NÃO devolva o ícone de manutenção para agrupar "Frota" por área: o ícone
 * aqui descreve a ação, não a seção. O desenho é o MESMO já usado no botão de
 * capturar foto em `pages/rentals/documents/rental-inspection-card.ts` —
 * reusado de propósito, porque duas câmeras diferentes no mesmo produto são
 * piores que nenhuma.
 */
const ICON_NOTES = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`;
const ICON_INSPECTION = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`;
const ICON_FINES = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
const ICON_INCIDENTS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m4.9 16.1 3.3-3.3"/><path d="M14 16H9m10 0h3v-3.15a1 1 0 0 0-.84-.99L16 11l-2.7-3.6a1 1 0 0 0-.8-.4H5.24a2 2 0 0 0-1.8 1.1l-.8 1.63A6 6 0 0 0 2 12.42V16h2"/><circle cx="6.5" cy="16.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/><path d="m18.5 3-1.7 3.4 2.7.6-2 3"/></svg>`;
const ICON_FINANCING = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`;
const ICON_IPVA = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>`;
const ICON_INSURANCE = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>`;
const ICON_MEMBERS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`;
const ICON_DRIVERS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
const ICON_WALLET = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z"/><path d="M16.5 14h.01"/></svg>`;
const ICON_EXPENSES = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/></svg>`;
const ICON_ADJUSTMENTS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4"/></svg>`;
const ICON_REPORTS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`;
const ICON_ROADMAP = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>`;
/* O mesmo jornal da prancha NovidadesPagina (canvas, 12/11). */
const ICON_NEWS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h11a2 2 0 0 1 2 2v13a1 1 0 0 0 2 0V9h-2M5 4v14a2 2 0 0 0 2 2h12M8 8h6M8 12h6M8 16h3"/></svg>`;
const ICON_BILLING = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`;
const ICON_COMPANY = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 9h.01"/><path d="M9 13h.01"/><path d="M9 17h.01"/><path d="M15 9h.01"/><path d="M15 13h.01"/><path d="M15 17h.01"/></svg>`;
const ICON_INTEGRATIONS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
/*
 * FIX-0553 — o desenho e o MESMO `user-plus` que a propria tela de Convites usa
 * no cabecalho (`pages/invites/invites.html`), reusado verbatim: o item do menu e
 * a tela que ele abre mostram o mesmo glifo, e nao ha dois desenhos de convite no
 * produto.
 */
const ICON_SETTINGS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
const ICON_PROFILE = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
const ICON_SUPPORT = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M20.52 3.48A11.9 11.9 0 0 0 12 0C5.37 0 0 5.37 0 12a11.9 11.9 0 0 0 1.72 6.19L0 24l5.99-1.68A11.94 11.94 0 0 0 12 24c6.63 0 12-5.37 12-12 0-3.19-1.24-6.19-3.48-8.52zM12 22a9.9 9.9 0 0 1-5.05-1.38l-.36-.21-3.55.99.99-3.47-.24-.36A9.9 9.9 0 0 1 2 12C2 6.48 6.48 2 12 2s10 4.48 10 10-4.48 10-10 10zm5.42-7.47c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.66.15-.2.3-.76.96-.93 1.15-.17.2-.35.22-.65.07-.3-.15-1.24-.46-2.36-1.46-.87-.78-1.46-1.73-1.63-2.03-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.66-1.6-.9-2.19-.24-.57-.48-.5-.66-.51h-.56c-.2 0-.5.07-.76.37-.26.3-1 1-1 2.44 0 1.44 1.03 2.83 1.17 3.03.15.2 2.04 3.11 4.94 4.36 2.9 1.25 2.9.83 3.42.78.52-.05 1.75-.71 2-1.4.24-.7.24-1.28.17-1.4-.07-.13-.27-.2-.57-.35z"/></svg>`;

const ICON_EARNINGS = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>`;

const DRIVER_ICONS: Record<DriverNavIcon, string> = {
  dashboard: ICON_DASHBOARD,
  finance: ICON_FINANCING,
  earnings: ICON_EARNINGS,
  costs: ICON_BILLING,
  goals: ICON_REPORTS,
  vehicle: ICON_VEHICLES,
  rental: ICON_RENTALS,
  inspection: ICON_INSPECTION,
  fines: ICON_FINES,
  alerts: ICON_ALERTS,
  roadmap: ICON_ROADMAP,
  news: ICON_NEWS,
  settings: ICON_SETTINGS,
  support: ICON_SUPPORT,
  profile: ICON_PROFILE,
};

/**
 * Menu do MOTORISTA (`driver-nav.ts`) traduzido para `NavItem`. Item sem URL some, grupo sem
 * filho some, e grupo com UM filho vira item — a mesma regra que `allowedItems` aplica aos
 * outros papéis, para o motorista nunca ver um grupo de um item só.
 */
export function buildDriverNavItems(routes: DriverNavRoutes): NavItem[] {
  const toItem = (entry: DriverNavEntry): NavItem | null => {
    const icon = DRIVER_ICONS[entry.icon];
    if (entry.children) {
      const children = entry.children
        .map(toItem)
        .filter((c): c is NavItem => c !== null);
      if (children.length === 0) return null;
      if (children.length === 1) return children[0];
      return { label: entry.label, icon, children, defaultOpen: entry.defaultOpen };
    }
    const route = entry.key ? routes[entry.key] : null;
    if (!route) return null;
    return {
      route,
      label: entry.label,
      icon,
      exactMatch: entry.exactMatch,
      badge: entry.key === 'novidades' ? 'news' : undefined,
      // Roadmap é aba de Novidades também para o motorista (menu novo, 13/11).
      activeAlso: entry.key === 'novidades' && routes.roadmap ? [routes.roadmap] : undefined,
      // Mesmo campo do `NAV_ITEMS`: `navItems`/`bottomNavItems` separam os dois menus igual.
      pinBottom: entry.pinBottom,
      account: entry.account,
    };
  };
  return DRIVER_NAV.map(toItem).filter((i): i is NavItem => i !== null);
}

/*
 * FEAT-0108 — `isAdmin` NÃO isenta do filtro de `roles`: os dois predicados são
 * independentes em `allowedItems`. Consequência, e ela é mudança de
 * comportamento numa população que JÁ está em produção: um PLATFORM_ADMIN SEM
 * papel de empresa perde Painel e Alertas do menu, porque ambos passaram a
 * exigir OWNER|MANAGER. É defensável — as duas telas são escopadas por empresa e
 * um admin sem empresa não tem o que ler nelas —, mas não estava escrito em
 * lugar nenhum, então fica escrito aqui. O item `/admin` acima não depende de
 * papel de empresa e continua aparecendo.
 */
export const NAV_ITEMS: NavItem[] = [
  { route: '/admin', label: 'Administração', icon: ICON_ADMIN, requiresPlatformAdmin: true },
  // FEAT-0108 — `/v1/dashboard/**` não está na lista de permitidos do FIX-0360:
  // para um DRIVER esta tela é 403 inteira, medido no backend por
  // `DriverScopeFilterOrderSecurityConfigTest` (GET /v1/dashboard/summary
  // responde 403 a um token de motorista). Sem `roles` ela era o primeiro item
  // do menu dele e a landing pós-login.
  {
    route: '/dashboard',
    label: 'Dashboard',
    icon: ICON_DASHBOARD,
    roles: ['OWNER', 'MANAGER'],
    tourKey: TOUR_ANCHORS.dashboard,
  },
  // A CASA DO MOTORISTA. `/dashboard` (acima) é da frota e 403 para ele; este é o painel
  // PRÓPRIO dele, onde registra e acompanha ganhos e custos. Só DRIVER: o caderno é do
  // motorista e o backend recusa os outros papéis. `roles` casa com o `roleGuard` da rota
  // `meu-painel` — a paridade em `sidebar-guard-parity.spec.ts` mede a igualdade. Sem
  // `tourKey`: o tour é o da frota e não começa aqui.
  {
    route: '/meu-painel',
    label: 'Painel',
    icon: ICON_DASHBOARD,
    roles: ['DRIVER'],
  },
  {
    // FEAT-0108 — DRIVER entra aqui: `/v1/rentals` e os sub-recursos do próprio
    // aluguel são EXATAMENTE o que o FIX-0360 libera para ele. Era o único item
    // do menu que servia ao motorista e o único que estava escondido dele.
    route: '/alugueis',
    label: 'Aluguéis',
    icon: ICON_RENTALS,
    roles: ['OWNER', 'MANAGER', 'DRIVER'],
    tourKey: TOUR_ANCHORS.rentals,
  },
  { route: '/anotacoes', label: 'Anotações', icon: ICON_NOTES, roles: ['OWNER', 'MANAGER'] },
  /*
   * MENU NOVO (canvas "Menu novo", 13/11, aprovado pelo dono): Frota só com o que é do carro
   * no dia a dia; o dinheiro (Gastos, Ajustes, Relatórios e os três custos fixos do carro) no
   * grupo Financeiro; Alertas saiu do menu (aba Vencimentos do sino); Roadmap virou aba de
   * Novidades; Novidades no pé; Suporte e Perfil no menu de três pontos do bloco do usuário.
   * Nenhuma URL mudou, só o menu. Os `roles` de cada item são os mesmos de antes: a paridade
   * com os guards é `sidebar-guard-parity.spec.ts`, e o que cada papel vê é `sidebar-roles.spec.ts`.
   */
  {
    label: 'Frota',
    icon: ICON_VEHICLES,
    tourKey: TOUR_ANCHORS.fleetGroup,
    children: [
      {
        route: '/veiculos',
        label: 'Veículos',
        icon: ICON_VEHICLES,
        roles: ['OWNER', 'MANAGER'],
        tourKey: TOUR_ANCHORS.vehicles,
      },
      // Proprietários (canvas de 11/12): donos dos carros administrados e o repasse do mês.
      { route: '/proprietarios', label: 'Proprietários', icon: ICON_OWNERS, roles: ['OWNER', 'MANAGER'] },
      { route: '/manutencoes', label: 'Manutenções', icon: ICON_MAINT, roles: ['OWNER', 'MANAGER'] },
      // FEAT-0142 — filha de Frota, entre Manutenções e Multas. `roles` casa com o `roleGuard`
      // da rota `/vistorias`. O MOTORISTA também vê este item (a entrada dele para continuar
      // uma vistoria); como o resto do grupo não é dele, `allowedItems` sobe o item para o
      // primeiro nível em vez de desenhar "Frota" com um filho só.
      {
        route: '/vistorias',
        label: 'Vistorias',
        icon: ICON_INSPECTION,
        roles: ['OWNER', 'MANAGER', 'DRIVER'],
      },
      { route: '/multas', label: 'Multas', icon: ICON_FINES, roles: ['OWNER', 'MANAGER'] },
      {
        route: '/sinistros',
        label: 'Sinistros',
        icon: ICON_INCIDENTS,
        roles: ['OWNER', 'MANAGER'],
      },
    ],
  },
  {
    route: '/motoristas',
    label: 'Motoristas',
    icon: ICON_DRIVERS,
    roles: ['OWNER', 'MANAGER'],
    tourKey: TOUR_ANCHORS.drivers,
  },
  {
    label: 'Financeiro',
    icon: ICON_WALLET,
    tourKey: TOUR_ANCHORS.financeGroup,
    children: [
      // FEAT-0425 — Gastos da locadora. `roles` casa com o `roleGuard` da rota `gastos`.
      { route: '/gastos', label: 'Gastos', icon: ICON_EXPENSES, roles: ['OWNER', 'MANAGER'] },
      // V141 — Ajustes (cobrança avulsa ao motorista). `roles` casa com o `roleGuard` da rota.
      { route: '/ajustes', label: 'Ajustes', icon: ICON_ADJUSTMENTS, roles: ['OWNER', 'MANAGER'] },
      // FIX-0607 — OWNER e MANAGER, como o `roleGuard` da rota `relatorios`.
      {
        route: '/relatorios',
        label: 'Relatórios',
        icon: ICON_REPORTS,
        roles: ['OWNER', 'MANAGER'],
        tourKey: TOUR_ANCHORS.reports,
      },
      {
        route: '/financiamentos',
        label: 'Financiamentos',
        icon: ICON_FINANCING,
        roles: ['OWNER', 'MANAGER'],
      },
      { route: '/seguros', label: 'Seguros', icon: ICON_INSURANCE, roles: ['OWNER', 'MANAGER'] },
      { route: '/ipva', label: 'IPVA', icon: ICON_IPVA, roles: ['OWNER', 'MANAGER'] },
    ],
  },
  // Plano e cobrança: só o dono (o gerente é "dono menos billing", FEAT-0228).
  { route: '/billing', label: 'Assinatura', icon: ICON_BILLING, roles: ['OWNER'] },
  {
    label: 'Configurações',
    icon: ICON_SETTINGS,
    tourKey: TOUR_ANCHORS.settingsGroup,
    children: [
      // FEAT-0228 — esta área é do OWNER e do MANAGER (gerente é dono MENOS billing). Não
      // reintroduza `roles: ['OWNER']` aqui: `sidebar-guard-parity.spec.ts` reprova.
      {
        route: '/configuracoes',
        label: 'Empresa',
        icon: ICON_COMPANY,
        roles: ['OWNER', 'MANAGER'],
        exactMatch: true,
      },
      {
        route: '/configuracoes/integracoes',
        label: 'Integrações',
        icon: ICON_INTEGRATIONS,
        roles: ['OWNER', 'MANAGER'],
        tourKey: TOUR_ANCHORS.integrations,
      },
      {
        route: '/configuracoes/contratos',
        label: 'Contratos',
        icon: ICON_COMPANY,
        roles: ['OWNER', 'MANAGER'],
        tourKey: TOUR_ANCHORS.contractTemplate,
      },
      // FEAT-0266/0267 — Membros mostra quem tem acesso E quem foi convidado; Convites não tem
      // item próprio (botão "Convidar pessoa" dentro de Membros).
      {
        route: '/configuracoes/membros',
        label: 'Membros',
        icon: ICON_MEMBERS,
        roles: ['OWNER', 'MANAGER'],
      },
    ],
  },
  // Novidades no pé (rodapé V2): os três papéis de empresa, como o `roleGuard` da rota. O
  // Roadmap é a aba ao lado, por isso o item acende também em `/roadmap`.
  {
    route: '/novidades',
    label: 'Novidades',
    icon: ICON_NEWS,
    roles: ['OWNER', 'MANAGER', 'DRIVER'],
    badge: 'news',
    pinBottom: true,
    activeAlso: ['/roadmap'],
    tourKey: TOUR_ANCHORS.roadmap,
  },
  // O Roadmap não tem guard de papel. Quem lê Novidades chega a ele pela aba; quem não lê
  // (sessão sem papel de empresa) continua com a linha própria, para não perder a tela.
  {
    route: '/roadmap',
    label: 'Roadmap',
    icon: ICON_ROADMAP,
    pinBottom: true,
    fallbackFor: '/novidades',
    tourKey: TOUR_ANCHORS.roadmap,
  },
  // Conta (menu de três pontos do bloco do usuário, na ordem do canvas: Perfil, Suporte, Sair).
  { route: '/perfil', label: 'Perfil', icon: ICON_PROFILE, pinBottom: true, account: true },
  // Suporte é de todos os papéis de empresa (o backend libera ao motorista os PRÓPRIOS
  // tickets); a rota tem o mesmo `roleGuard`.
  {
    route: '/suporte',
    label: 'Suporte',
    icon: ICON_SUPPORT,
    roles: ['OWNER', 'MANAGER', 'DRIVER'],
    pinBottom: true,
    account: true,
  },
];

export { SIDEBAR_WIDTH_COLLAPSED, SIDEBAR_WIDTH_EXPANDED } from './sidebar-width';

/** Duas iniciais do nome ("Marina Lopes" → "ML"). */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return (parts[0].charAt(0) + last).toUpperCase();
}

@Component({
  selector: 'app-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PersonNamePipe,
    NgTemplateOutlet,
    RouterLink,
    RouterLinkActive,
    CompanySwitcher,
    ClickOutsideDirective,
    NgComponentOutlet,
  ],
  host: { '(document:keydown.escape)': 'onEscape()', '[@.disabled]': 'reducedMotion' },
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
  animations: [
    trigger('sidebarWidth', [
      state('expanded', style({ width: SIDEBAR_WIDTH_EXPANDED })),
      state('collapsed', style({ width: SIDEBAR_WIDTH_COLLAPSED })),
      transition('expanded <=> collapsed', animate('300ms cubic-bezier(0.32, 0.72, 0, 1)')),
    ]),
    trigger('fadeLabel', [
      transition(':enter', [
        style({ opacity: 0, width: 0, overflow: 'hidden' }),
        animate('200ms 100ms ease-out', style({ opacity: 1, width: '*' })),
      ]),
      transition(':leave', [
        style({ opacity: 1, overflow: 'hidden' }),
        animate('150ms ease-in', style({ opacity: 0, width: 0 })),
      ]),
    ]),
    trigger('dropdownSlide', [
      transition(':enter', [
        style({ height: 0, opacity: 0, overflow: 'hidden' }),
        animate('300ms cubic-bezier(0.32, 0.72, 0, 1)', style({ height: '*', opacity: 1 })),
      ]),
      transition(':leave', [
        style({ overflow: 'hidden' }),
        animate('240ms cubic-bezier(0.32, 0.72, 0, 1)', style({ height: 0, opacity: 0 })),
      ]),
    ]),
    trigger('overlayFade', [
      transition(':enter', [
        style({ opacity: 0 }),
        animate('200ms ease-out', style({ opacity: 1 })),
      ]),
      transition(':leave', [animate('200ms ease-in', style({ opacity: 0 }))]),
    ]),
    trigger('mobileSlide', [
      transition(':enter', [
        style({ transform: 'translateX(-100%)' }),
        animate('340ms cubic-bezier(0.32, 0.72, 0, 1)', style({ transform: 'translateX(0)' })),
      ]),
      transition(':leave', [
        animate('280ms cubic-bezier(0.32, 0.72, 0, 1)', style({ transform: 'translateX(-102%)' })),
      ]),
    ]),
    trigger('rotateTenantChevron', [
      state('closed', style({ transform: 'rotate(0deg)' })),
      state('open', style({ transform: 'rotate(180deg)' })),
      transition('closed <=> open', animate('250ms cubic-bezier(0.4, 0, 0.2, 1)')),
    ]),
  ],
})
export class Sidebar {
  /**
   * FIX-0864 — a MESMA sidebar serve a área de administração: quem monta passa o modelo de menu
   * (já filtrado) no lugar do `NAV_ITEMS`. `null` = menu de empresa, como sempre foi.
   */
  readonly navModel = input<readonly NavItem[] | null>(null);
  /** Cartão do topo no lugar do seletor de empresa; `null` = o da empresa selecionada. */
  readonly headerCard = input<SidebarHeaderCard | null>(null);
  /** Gaveta do celular como diálogo modal (Tab preso, Esc fecha, foco volta ao ☰). */
  readonly modalDrawer = input(false);
  readonly menuLabel = input('Menu principal');
  /**
   * "Teste · N dias" ao lado do papel, no bloco da empresa (prancha `OnbFxTesteMenuProp`).
   * Quem monta calcula a partir do `access-status` já carregado; `null` = sem chip.
   */
  readonly trialLabel = input<string | null>(null);

  protected readonly layout = inject(LayoutStore);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly drawer = viewChild<ElementRef<HTMLElement>>('drawer');
  private readonly accountMenu = viewChild<ElementRef<HTMLElement>>('accountMenu');
  private readonly accountTrigger = viewChild<ElementRef<HTMLButtonElement>>('accountTrigger');
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');
  private readonly sanitizer = inject(DomSanitizer);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly driverRoutes = inject(DRIVER_NAV_ROUTES);
  private readonly newsBadge = inject(NewsUnreadBadgeStore);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  private readonly userState = signal<ReadonlyMap<string, 'open' | 'closed'>>(new Map());

  /**
   * Papel que DECIDE o que o menu oferece.
   *
   * FIX-0456 — vem do TOKEN, a MESMA fonte que o `roleGuard` consulta
   * (`services/role.guard.ts`). Antes vinha de `layout.selectedTenant().role`,
   * que é o espelho em `sessionStorage`: duas fontes para o mesmo fato,
   * concordando por sorte. Quando divergissem, o menu ofereceria o que o guard
   * recusa — e o `roleGuard` REDIRECIONA para `/dashboard` em vez de mostrar
   * um erro, então a pessoa tocaria, a tela trocaria e nada explicaria por quê.
   * Num app multi-empresa a divergência é rotina: trocar de empresa deixa o
   * espelho com o papel da ANTERIOR até o commit.
   *
   * O sinal do tenant é lido aqui como GATILHO de reexecução, não como valor:
   * a troca grava o tenant DEPOIS de o token novo chegar
   * (`layout.store.ts` `selectTenant` → `commitTenant`), então ele é o
   * momento certo para reavaliar — e o valor já é o do token novo.
   */
  private readonly menuRole = computed<string | null>(() => {
    this.layout.selectedTenant();
    return this.session.getCompanyRoleFromToken();
  });

  /**
   * O MOTORISTA tem um menu próprio, o do protótipo (`driver-nav.ts`); dono e gerente seguem
   * com `NAV_ITEMS`, intocado. Mesmo papel, mesma fonte (o token) que decide o resto do menu.
   */
  protected readonly isDriverMenu = computed(
    () => this.navModel() === null && this.menuRole() === 'DRIVER',
  );

  /** Quem aparece no cartão do topo: a pessoa passada pela área, ou a empresa selecionada. */
  protected readonly headerView = computed<SidebarHeaderCard>(() => {
    const card = this.headerCard();
    if (card) return card;
    const tenant = this.layout.selectedTenant();
    return { initial: tenant.initial, name: tenant.name, subtitle: this.roleLabel(tenant.role) };
  });

  /** Bloco da empresa (papel em cinza, menu novo) ou cartão da área (papel em laranja, como era). */
  protected readonly isCompanyCard = computed(() => this.headerCard() === null);

  /**
   * Selo do nível ao lado do nome da empresa (canvas de selos, 07/12), só para dono e gerente
   * e só quando a lista `features` da sessão cita `COMPANY_ACHIEVEMENTS`. O selo em si vem num
   * import sob demanda (fora do bundle inicial); desligado, o bloco da empresa fica como antes.
   */
  protected readonly levelSealOn = computed(() => {
    featuresSessionVersion();
    const role = this.menuRole();
    return (
      this.isCompanyCard() &&
      (role === 'OWNER' || role === 'MANAGER') &&
      isFeatureListed(this.session.getItem('features'), COMPANY_ACHIEVEMENTS_FEATURE)
    );
  });

  /**
   * O componente do selo, importado sob demanda na primeira vez que a chave aparece: fica num
   * pedaço próprio do build, fora do bundle inicial. Chave desligada = nada é importado.
   */
  protected readonly levelSeal = signal<Type<unknown> | null>(null);
  protected readonly levelSealInputs = computed(() => ({
    companyId: this.layout.selectedTenant().id,
  }));
  private readonly loadLevelSeal = effect(() => {
    if (!this.levelSealOn() || untracked(this.levelSeal)) return;
    import('../achievements/sidebar-level-seal').then(
      (m) => this.levelSeal.set(m.SidebarLevelSeal),
      () => undefined,
    );
  });

  /**
   * Checklist "Comece por aqui" (canvas "Checklist: onde fica", 08/12, opção A): o chip
   * "Passo X de 4" embaixo do bloco da empresa e a folha dos passos, desenhada aqui fora da
   * gaveta para abrir em qualquer tela. Mesma chave e mesmo import sob demanda do selo.
   */
  protected readonly checklist = signal<{ chip: Type<unknown>; host: Type<unknown> } | null>(null);
  protected readonly checklistHostInputs = computed(() => ({
    isOwner: this.menuRole() === 'OWNER',
  }));
  private readonly loadChecklist = effect(() => {
    if (!this.levelSealOn() || untracked(this.checklist)) return;
    import('../achievements/sidebar-checklist').then(
      (m) => this.checklist.set({ chip: m.SidebarStepChip, host: m.ChecklistSheetHost }),
      () => undefined,
    );
  });

  /** Movimento reduzido pedido pelo sistema: as animações do menu ficam desligadas. */
  protected readonly reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Menu de três pontos da conta (Perfil, Suporte, Sair). */
  protected readonly accountMenuOpen = signal(false);

  /**
   * Label enter animation (`fadeLabel`: width 0 -> auto with `truncate`) must NOT play on the
   * first paint: on a hard reload the main thread is busy, the animation freezes part-way and
   * the owner saw 'Administra…', 'Dashbo…' until it finished. Disabled for the first render only.
   */
  protected readonly animationsDisabled = signal(true);

  constructor() {
    afterNextRender(() => this.animationsDisabled.set(false));
    // Gaveta modal aberta: o foco vai para o Fechar; fechada, volta para o ☰ de quem abriu.
    let wasOpen = false;
    let opener: HTMLElement | null = null;
    effect(() => {
      const open = this.modalDrawer() && this.layout.isMobile() && this.layout.isMobileOpen();
      if (open && !wasOpen) {
        // Guarda quem tinha o foco ao abrir (o ☰ que o usuário tocou), sem saber que ele é o
        // ☰: o Sidebar não depende do marcador de nenhuma barra de topo.
        const active = this.doc.activeElement;
        opener = active instanceof HTMLElement && active !== this.doc.body ? active : null;
        afterNextRender(() => this.closeButton()?.nativeElement.focus(), {
          injector: this.injector,
        });
      } else if (!open && wasOpen) {
        if (opener?.isConnected) opener.focus();
        opener = null;
      }
      wasOpen = open;
    });
  }

  /**
   * "Administração" segue o TOKEN, relido a cada troca de tenant — o mesmo gatilho do
   * `menuRole`. Precisa de gatilho próprio: o admin é OWNER da própria empresa e o papel da
   * sessão "Ver como empresa" também é OWNER, então `menuRole` não muda e, sem isto, o item
   * ficava congelado — visível durante a sessão e ausente depois de sair (AUDIT 2026-10-25 F2).
   */
  private readonly isPlatformAdmin = computed(() => {
    this.layout.selectedTenant();
    return this.session.isPlatformAdmin();
  });

  private readonly allowedItems = computed<NavItem[]>(() => {
    const model = this.navModel();
    if (model) return [...model];
    if (this.isDriverMenu()) return buildDriverNavItems(this.driverRoutes);
    const role = this.menuRole();
    const isAdmin = this.isPlatformAdmin();
    const passes = (item: NavItem) => {
      if (item.requiresPlatformAdmin && !isAdmin) return false;
      if (item.roles && !(role && item.roles.includes(role))) return false;
      return true;
    };
    const visible = NAV_ITEMS.reduce<NavItem[]>((acc, item) => {
      if (!passes(item)) return acc;
      if (item.children) {
        const visibleChildren = item.children.filter(passes);
        if (visibleChildren.length === 0) return acc;
        // Grupo com UM filho visível não é grupo: "Frota" com só "Vistorias" diria ao
        // motorista que ele tem uma frota. O filho sobe para o primeiro nível. Nenhum
        // grupo de OWNER/MANAGER cai aqui (todos têm vários filhos), então o menu
        // deles não muda.
        if (visibleChildren.length === 1) {
          acc.push(visibleChildren[0]);
          return acc;
        }
        acc.push({ ...item, children: visibleChildren });
      } else {
        acc.push(item);
      }
      return acc;
    }, []);
    // `fallbackFor`: a linha só fica quando o item que ela substitui não está no menu.
    const shown = new Set(visible.map((item) => item.route).filter(Boolean));
    return visible.filter((item) => !item.fallbackFor || !shown.has(item.fallbackFor));
  });

  protected readonly navItems = computed(() =>
    this.allowedItems().filter((item) => !item.pinBottom),
  );

  /** Linhas do pé (Novidades; na área de administração, as do modelo dela). */
  protected readonly bottomNavItems = computed(() =>
    this.allowedItems().filter((item) => item.pinBottom && !item.account),
  );

  /** Perfil e Suporte: o menu de três pontos do bloco do usuário (rodapé V2). */
  protected readonly accountItems = computed(() =>
    this.allowedItems().filter((item) => item.pinBottom && item.account),
  );

  /**
   * Nome de quem está logado, para o bloco do usuário no pé — a mesma fonte do Perfil
   * (`sessionStorage.name`, gravado por `/auth/me`). Relido a cada troca de empresa.
   */
  protected readonly userName = computed(() => {
    this.layout.selectedTenant();
    return this.session.getItem('name') || 'Sua conta';
  });

  protected readonly userInitials = computed(() => initialsOf(this.userName()));

  /** Coluna do computador recolhida (só ícones). */
  protected readonly collapsedDesk = computed(
    () => this.layout.isCollapsed() && !this.layout.isMobile(),
  );

  protected isExpanded(item: NavItem): boolean {
    const state = this.userState().get(item.label);
    if (state) return state === 'open';
    if (item.defaultOpen) return true;
    const url = this.currentUrl();
    return item.children?.some((c) => !!c.route && url.startsWith(c.route)) ?? false;
  }

  /** Algum filho do grupo é a página atual. */
  protected groupHasActive(item: NavItem): boolean {
    return item.children?.some((c) => this.isRouteActive(c.route, c.exactMatch)) ?? false;
  }

  /**
   * Grupo pintado como item ativo (o MESMO `.active-link`): fechado, ou com a coluna
   * recolhida, enquanto a página atual é de um filho — senão a pessoa não veria onde está.
   */
  protected groupPill(item: NavItem): boolean {
    return this.groupHasActive(item) && (this.collapsedDesk() || !this.isExpanded(item));
  }

  /** Item de `activeAlso` (Novidades): o realce é calculado aqui, não pelo `routerLinkActive`. */
  protected isActive(item: NavItem): boolean {
    if (this.isRouteActive(item.route, item.exactMatch)) return true;
    return item.activeAlso?.some((route) => this.isRouteActive(route, false)) ?? false;
  }

  private isRouteActive(route: string | undefined, exact: boolean | undefined): boolean {
    if (!route) return false;
    const path = this.currentUrl().split(/[?#]/)[0];
    return exact ? path === route : path === route || path.startsWith(`${route}/`);
  }

  /** Contador de Novidades (rodapé V2): só o número; some em zero. */
  protected badgeText(item: NavItem): string {
    if (item.badge !== 'news') return '';
    const n = this.newsBadge.unread();
    if (n <= 0) return '';
    return n > 99 ? '99+' : `${n}`;
  }

  /** Rótulo acessível do item com contador ("Novidades, 2 novas"). */
  protected itemAriaLabel(item: NavItem): string {
    const label = item.badge === 'news' ? this.newsBadge.label() : '';
    return label ? `${item.label}, ${label}` : item.label;
  }

  protected safeIcon(icon: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(icon);
  }

  protected onMobileOverlayClick(): void {
    this.layout.closeMobile();
  }

  protected onNavClick(): void {
    if (this.layout.isMobile()) {
      this.layout.closeMobile();
    }
  }

  protected onParentClick(item: NavItem): void {
    // Coluna recolhida: o toque abre a coluna COM o grupo aberto — alternar fecharia o grupo da
    // página atual, que já estava aberto por baixo (review L5).
    const expandingColumn = this.layout.isCollapsed() && !this.layout.isMobile();
    if (expandingColumn) this.layout.isCollapsed.set(false);
    const open = expandingColumn ? true : !this.isExpanded(item);
    this.userState.update((prev) => {
      const next = new Map(prev);
      next.set(item.label, open ? 'open' : 'closed');
      return next;
    });
  }

  protected onEscape(): void {
    if (this.accountMenuOpen()) {
      this.closeAccountMenu(true);
      return;
    }
    if (this.modalDrawer() && this.layout.isMobile() && this.layout.isMobileOpen()) {
      this.layout.closeMobile();
    }
  }

  /**
   * Mantém o Tab dentro da gaveta modal. Mesmo algoritmo e seletor do `core/bottom-sheet`
   * (lá o método é interno ao componente). `(keydown.tab)` não dispara com Shift, por isso o
   * ouvinte é o `keydown` inteiro e a tecla é conferida aqui.
   */
  protected trapTab(event: Event): void {
    const key = event as KeyboardEvent;
    if (!this.modalDrawer() || key.key !== 'Tab') return;
    const panel = this.drawer()?.nativeElement;
    if (!panel) return;
    const items = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    );
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (key.shiftKey && this.doc.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!key.shiftKey && this.doc.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /** Nome no bloco do usuário: abre o Perfil; com a coluna recolhida, abre a coluna e o menu. */
  protected onUserClick(): void {
    if (this.collapsedDesk()) {
      this.layout.isCollapsed.set(false);
      this.openAccountMenu();
      return;
    }
    const perfil = this.accountItems().find((i) => i.route === '/perfil');
    if (perfil?.route) void this.router.navigateByUrl(perfil.route);
    this.onNavClick();
  }

  protected toggleAccountMenu(): void {
    if (this.accountMenuOpen()) this.closeAccountMenu(false);
    else this.openAccountMenu();
  }

  private openAccountMenu(): void {
    this.accountMenuOpen.set(true);
    afterNextRender(
      () => this.accountMenu()?.nativeElement.querySelector<HTMLElement>('[role="menuitem"]')?.focus(),
      { injector: this.injector },
    );
  }

  protected closeAccountMenu(returnFocus: boolean): void {
    this.accountMenuOpen.set(false);
    if (returnFocus) this.accountTrigger()?.nativeElement.focus();
  }

  /** O `pointerdown` no próprio ⋮ não conta como "fora": o clique dele é quem alterna. */
  protected onAccountMenuOutside(event: Event): void {
    const trigger = this.accountTrigger()?.nativeElement;
    if (trigger && event.target instanceof Node && trigger.contains(event.target)) return;
    this.closeAccountMenu(false);
  }

  protected onAccountItem(): void {
    this.closeAccountMenu(false);
    this.onNavClick();
  }

  /** Setas para cima/baixo percorrem Perfil, Suporte e Sair. */
  protected onAccountMenuKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = Array.from(
      this.accountMenu()?.nativeElement.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(this.doc.activeElement as HTMLElement);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    items[(current + step + items.length) % items.length].focus();
  }

  /**
   * Sair: o mesmo caminho do botão do Perfil. `AuthService` é pedido só aqui, no toque, para o
   * menu não passar a exigir `HttpClient` de quem o monta.
   */
  protected logout(): void {
    this.closeAccountMenu(false);
    this.layout.closeMobile();
    this.injector.get(AuthService).logout();
    void this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  /** Papel traduzido para exibição; string vazia quando não há papel. */
  protected roleLabel(role: string | undefined): string {
    if (!role) return '';
    return companyRoleLabel(role);
  }

  /** Tooltip do switcher quando a sidebar está colapsada no desktop: "Empresa · Papel". */
  protected cardTitle(card: SidebarHeaderCard): string {
    return card.subtitle ? `${card.name} · ${card.subtitle}` : card.name;
  }

  protected onSelectTenant(tenant: Tenant): void {
    this.layout.selectTenant(tenant);
  }

  protected trackByKey(_index: number, item: NavItem): string {
    // Rótulo + rota: o menu de administração repete rota entre itens (ex.: grupo e filho).
    return `${item.label}|${item.route ?? ''}`;
  }

  protected trackByTenantId(_index: number, item: Tenant): string {
    return item.id;
  }
}
