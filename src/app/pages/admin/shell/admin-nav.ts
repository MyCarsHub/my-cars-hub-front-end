import { Signal, computed, inject } from '@angular/core';

import { LayoutStore } from '../../../components/core/layouts/layout.store';
import type { NavItem } from '../../../components/sidebar/nav-items';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { SessionService } from '../../../services/session.service';
import { homeRouteForRole } from '../../../utils/home-route';
import { buildAdminNavItems, visibleAdminMenu } from './admin-menu';

const ICON_BACK = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 6l-6 6l6 6M4 12h16"/></svg>`;
const ICON_PROFILE = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;

/**
 * O menu da ADMINISTRAÇÃO já filtrado pela capacidade do papel: a coluna, a gaveta e a barra de baixo
 * do celular leem daqui. Quem pede a capacidade ao servidor é o `AdminSidebar`. Contexto de injeção.
 */
export function injectAdminNav(): Signal<NavItem[]> {
  const layout = inject(LayoutStore);
  const caps = inject(AdminCapabilitiesService);
  const session = inject(SessionService);

  /** Volta para a casa do papel na empresa do admin; relido a cada troca de credencial. */
  const appHome = computed(() => {
    layout.selectedTenant();
    return homeRouteForRole(session.getCompanyRoleFromToken());
  });

  return computed<NavItem[]>(() => {
    // `capabilities()` é lido para o menu recalcular quando o papel chega; sem `self`, nada de
    // item de administração (falha fechada) — só a saída da área e o Perfil.
    caps.capabilities();
    const adminItems = caps.self()
      ? buildAdminNavItems(visibleAdminMenu((code) => caps.can(code)))
      : [];
    return [
      ...adminItems,
      { route: appHome(), label: 'Voltar ao app', icon: ICON_BACK, glyph: 'arrow-left', pinBottom: true },
      { route: '/perfil', label: 'Perfil', icon: ICON_PROFILE, glyph: 'user', pinBottom: true },
    ];
  });
}
