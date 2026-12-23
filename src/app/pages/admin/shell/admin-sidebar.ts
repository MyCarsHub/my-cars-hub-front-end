import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Sidebar, SidebarHeaderCard } from '../../../components/sidebar/sidebar';
import { AdminCapabilitiesService } from '../../../services/admin-capabilities.service';
import { SessionService } from '../../../services/session.service';
import { injectAdminNav } from './admin-nav';

/**
 * Menu da administração (FIX-0864): NÃO tem visual próprio. É a `app-sidebar` do app, a mesma de
 * item, grupo, ativo, Recolher e gaveta, alimentada com o modelo de menu da administração e com o
 * cartão da pessoa no lugar do seletor de empresa. O `AppShell` monta este no lugar do menu de
 * empresa quando a URL está em `/admin`.
 *
 * Os itens seguem a capacidade do papel (`AdminCapabilitiesService`); sem resposta do servidor,
 * nenhum item aparece: falha fechada. O servidor confere de novo em toda rota.
 */
@Component({
  selector: 'app-admin-sidebar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Sidebar],
  host: { class: 'contents' },
  template: `
    <app-sidebar
      [navModel]="navModel()"
      [headerCard]="headerCard()"
      [modalDrawer]="true"
      menuLabel="Menu da administração"
    />
  `,
})
export class AdminSidebar {
  private readonly caps = inject(AdminCapabilitiesService);
  private readonly session = inject(SessionService);

  protected readonly headerCard = computed<SidebarHeaderCard>(() => {
    const identity = this.session.getIdentityFromToken();
    const name = identity?.name || identity?.email || 'Administrador';
    return {
      initial: name.trim().charAt(0).toUpperCase() || 'A',
      name,
      subtitle: this.caps.self()?.adminRoleLabel ?? '',
    };
  });

  protected readonly navModel = injectAdminNav();

  constructor() {
    this.caps.ensureLoaded().subscribe();
  }
}
