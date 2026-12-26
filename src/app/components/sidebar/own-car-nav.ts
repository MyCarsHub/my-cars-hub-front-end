import {
  ICON_BILLING,
  ICON_DASHBOARD,
  ICON_EARNINGS,
  ICON_FINES,
  ICON_NEWS,
  ICON_PROFILE,
  ICON_REPORTS,
  ICON_SUPPORT,
  ICON_VEHICLES,
} from './nav-icons';
import type { NavItem } from './nav-items';

/** The pages that only the driver with his own car has. */
export const OWN_CAR_PAGES: readonly string[] = ['/meu-carro', '/minhas-multas', '/meu-plano'];

/**
 * Menu of the driver with his own car (drawing `MdoMenu`): his money, his car and his account. It
 * is a list apart from `DRIVER_NAV`, which stays as it is for who was invited by a rental company.
 * Only pages that exist are here; the drawing also has maintenance, documents and calendar.
 */
export const OWN_CAR_NAV: readonly NavItem[] = [
  {
    route: '/meu-painel',
    label: 'Início',
    icon: ICON_DASHBOARD,
    glyph: 'home',
    exactMatch: true,
    dock: 'Início',
  },
  {
    route: '/meu-painel/ganhos',
    label: 'Ganhos',
    icon: ICON_EARNINGS,
    glyph: 'money',
    dock: 'Dinheiro',
  },
  { route: '/meu-painel/custos', label: 'Custos', icon: ICON_BILLING, glyph: 'wallet' },
  { route: '/meu-carro', label: 'Meu carro', icon: ICON_VEHICLES, glyph: 'car', dock: 'Carro' },
  { route: '/minhas-multas', label: 'Multas', icon: ICON_FINES, glyph: 'alert', dock: 'Multas' },
  { route: '/meu-painel/metas', label: 'Metas', icon: ICON_REPORTS, glyph: 'target' },
  { route: '/meu-plano', label: 'Plano', icon: ICON_BILLING, glyph: 'card' },
  {
    route: '/novidades',
    label: 'Novidades',
    icon: ICON_NEWS,
    glyph: 'news',
    badge: 'news',
    activeAlso: ['/roadmap'],
  },
  {
    route: '/perfil',
    label: 'Perfil',
    icon: ICON_PROFILE,
    glyph: 'user',
    pinBottom: true,
    account: true,
  },
  {
    route: '/suporte',
    label: 'Suporte',
    icon: ICON_SUPPORT,
    glyph: 'phone',
    pinBottom: true,
    account: true,
  },
];

/** In the bar of the phone the money pages are ONE place, and any of them lights it. */
export function ownCarBar(items: readonly NavItem[]): NavItem[] {
  return items.map((item) =>
    item.dock === 'Dinheiro'
      ? { ...item, glyph: 'wallet', activeAlso: ['/meu-painel/custos', '/meu-painel/metas'] }
      : item,
  );
}
