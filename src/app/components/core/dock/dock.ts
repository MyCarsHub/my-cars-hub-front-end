import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { isNavItemActive } from '../../sidebar/nav-menu';
import type { NavItem } from '../../sidebar/nav-items';
import { Icon } from '../icon/icon';
import type { IconName } from '../icon/icon-set';

/** Um lugar principal da barra. */
export interface DockPlace {
  readonly label: string;
  readonly icon: IconName;
  readonly route: string;
  /** A página atual é desta área. */
  readonly active: boolean;
  /** A página atual é exatamente a que o toque abre. */
  readonly current: boolean;
}

/** O botão redondo laranja: um link (`route`) ou um botão que avisa em `actionClick`. */
export interface DockAction {
  readonly label: string;
  readonly route?: string;
}

/** Os itens de menu marcados com `dock`, na ordem do menu, vistos da página `url`. */
export function dockPlaces(
  items: readonly Pick<
    NavItem,
    'route' | 'exactMatch' | 'activeAlso' | 'children' | 'glyph' | 'dock'
  >[],
  url: string,
): DockPlace[] {
  const path = url.split(/[?#]/, 1)[0];
  return items.flatMap((item): DockPlace[] => {
    const route = item.route ?? item.children?.[0]?.route;
    if (!item.dock || !item.glyph || !route) return [];
    return [
      {
        label: item.dock,
        icon: item.glyph,
        route,
        active: isNavItemActive(item, url),
        current: path === route,
      },
    ];
  });
}

const PLACE = 'place flex h-13 min-w-11 items-center justify-center rounded-full';
const PLACE_ON = `${PLACE} flex-none bg-black px-3 @max-[18.5rem]:px-2 @max-[17.5rem]:px-1.5 text-white dark:bg-white dark:text-black`;
const PLACE_OFF = `${PLACE} flex-1 text-fg-soft hover:text-fg`;

/**
 * A barra flutuante de baixo, no alcance do polegar: os lugares principais, Menu e a ação laranja.
 * Só ícones; o lugar atual abre numa pílula com o nome. Não sabe de papel, de rota nem de casca:
 * quem a usa entrega os lugares prontos (`dockPlaces`) e a posiciona (`absolute` ou `fixed`, com
 * z-index, que é o que segura o véu atrás dela). A altura que ela ocupa é `DOCK_SPACE`.
 */
@Component({
  selector: 'app-dock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon],
  host: { class: 'pointer-events-none block' },
  template: `
    <!-- O fim da página some atrás da barra em vez de brigar com ela. -->
    <div
      class="absolute inset-x-0 -top-3.5 bottom-0 -z-10 bg-linear-to-t from-canvas from-60% to-transparent md:hidden"
      aria-hidden="true"
    ></div>
    <div
      class="mx-auto flex w-full max-w-120 items-center justify-center gap-2 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <nav
        [attr.aria-label]="ariaLabel()"
        class="bar @container pointer-events-auto flex h-15.5 min-w-0 flex-1 rounded-full p-1.25 shadow-xl"
      >
        @for (place of places(); track place.route) {
          <a
            [routerLink]="place.route"
            [class]="place.active ? on : off"
            [attr.aria-label]="place.label"
            [attr.aria-current]="place.current ? 'page' : place.active ? 'true' : null"
            [attr.data-dock-place]="place.route"
          >
            <app-icon
              [name]="place.icon"
              [size]="24"
              [class]="place.active ? iconRoom(place.label) : ''"
            />
            <span class="name" [class.open]="place.active" aria-hidden="true"
              ><span class="text-sm font-semibold">{{ place.label }}</span></span
            >
          </a>
        }
        <button
          type="button"
          [class]="elsewhere() ? on : off"
          aria-label="Menu"
          aria-haspopup="dialog"
          [attr.aria-expanded]="menuOpen()"
          (click)="menuClick.emit()"
          data-dock-menu
        >
          <app-icon name="menu" [size]="24" />
          <span class="name" [class.open]="elsewhere()" aria-hidden="true"
            ><span class="text-sm font-semibold">Menu</span></span
          >
        </button>
      </nav>

      @if (action(); as act) {
        @if (act.route; as route) {
          <a
            [routerLink]="route"
            [class]="actionClass"
            [attr.aria-label]="act.label"
            data-dock-action
          >
            <app-icon name="plus" [size]="28" />
          </a>
        } @else {
          <button
            type="button"
            [class]="actionClass"
            [attr.aria-label]="act.label"
            (click)="actionClick.emit()"
            data-dock-action
          >
            <app-icon name="plus" [size]="28" />
          </button>
        }
      }
    </div>
  `,
  styles: `
    .bar {
      background: var(--color-surface);
    }
    /* O cinza-carvão do desenho, tirado dos dois tons do escuro. */
    :host-context(.dark) .bar {
      background: color-mix(in srgb, var(--color-surface-strong) 40%, var(--color-surface));
    }
    .place:focus-visible {
      outline: 2px solid var(--color-primary-400);
      outline-offset: -2px;
    }
    /* O nome abre e fecha na largura dele: a pílula cresce no lugar, sem empurrão seco. */
    .name {
      display: grid;
      grid-template-columns: 0fr;
    }
    .name > span {
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
    }
    .name.open {
      grid-template-columns: 1fr;
    }
    .name.open > span {
      padding-inline: 0.375rem 0.125rem;
    }
    /* Telefone de 360px com a ação ao lado: só o nome na pílula, e os vizinhos seguem com 44px. */
    @container (max-width: 17.5rem) {
      .name.open > span {
        padding-inline: 0;
      }
    }
    @media (prefers-reduced-motion: no-preference) {
      .place {
        transition:
          flex-grow var(--dock-t),
          padding var(--dock-t),
          background-color var(--dock-t),
          color var(--dock-t);
        --dock-t: 320ms var(--ease-ios);
      }
      .place:active {
        opacity: 0.7;
      }
      .name {
        transition: grid-template-columns 320ms var(--ease-ios);
      }
    }
  `,
})
export class Dock {
  readonly places = input.required<readonly DockPlace[]>();
  readonly ariaLabel = input('Principal');
  readonly action = input<DockAction | null>(null);
  readonly menuOpen = input(false);

  readonly menuClick = output<void>();
  /** Só da ação sem `route`. */
  readonly actionClick = output<void>();

  /** A página não é de nenhum lugar da barra: ela veio do Menu, e é ele que fica marcado. */
  protected readonly elsewhere = computed(() => !this.places().some((place) => place.active));

  /** Sem largura para tudo, o nome fica e o desenho sai: antes nos nomes longos ("Financeiro"). */
  protected iconRoom(label: string): string {
    return label.length > 8 ? '@max-[18.5rem]:hidden' : '@max-[17.5rem]:hidden';
  }

  protected readonly on = PLACE_ON;
  protected readonly off = PLACE_OFF;
  protected readonly actionClass =
    'press pointer-events-auto grid size-15.5 shrink-0 place-items-center rounded-full bg-primary-500 ' +
    'text-white shadow-xl hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 ' +
    'focus-visible:outline-primary-400';
}
