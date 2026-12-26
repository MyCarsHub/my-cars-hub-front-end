import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AccessService } from '../../services/access.service';
import { ROUTE_ACCESS } from '../../services/route-access';
import { type LinkTab, LinkTabs } from '../core/link-tabs/link-tabs';

const TABS: readonly [LinkTab, LinkTab] = [
  { label: 'Novidades', route: '/novidades' },
  { label: 'Roadmap', route: '/roadmap' },
];

/**
 * Abas **Novidades | Roadmap** no topo das duas páginas (menu novo, prancha 4): o Roadmap
 * deixou de ser item do menu e virou a aba ao lado de Novidades.
 *
 * Quem não lê Novidades (sessão sem papel de empresa) não vê as abas: para ele o Roadmap
 * continua sendo uma página sozinha.
 */
@Component({
  selector: 'app-news-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LinkTabs],
  host: { class: 'block' },
  template: `
    @if (visible()) {
      <app-link-tabs
        ariaLabel="Novidades e Roadmap"
        data-news-tabs
        [tabs]="tabs"
        [active]="'/' + active()"
      />
    }
  `,
})
export class NewsTabs {
  readonly active = input.required<'novidades' | 'roadmap'>();

  private readonly access = inject(AccessService);

  protected readonly tabs = TABS;
  protected readonly visible = computed(() => this.access.admits(ROUTE_ACCESS.news));
}
