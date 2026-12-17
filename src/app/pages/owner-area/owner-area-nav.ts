/**
 * Menu da área do PROPRIETÁRIO: quatro abas, sempre visíveis (barra de baixo no celular, abas no
 * topo a partir de `lg`). Sem badges numéricos, como o menu do motorista.
 */
export type OwnerNavIcon = 'home' | 'cars' | 'fines' | 'payouts';

export interface OwnerNavItem {
  label: string;
  route: string;
  icon: OwnerNavIcon;
  /** Início não acende nas abas filhas. */
  exact: boolean;
}

export const OWNER_NAV: readonly OwnerNavItem[] = [
  { label: 'Início', route: '/proprietario', icon: 'home', exact: true },
  { label: 'Carros', route: '/proprietario/carros', icon: 'cars', exact: false },
  { label: 'Multas', route: '/proprietario/multas', icon: 'fines', exact: false },
  { label: 'Repasses', route: '/proprietario/repasses', icon: 'payouts', exact: false },
];
