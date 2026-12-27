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
  /** Sem ele o botão é o de criar (o mais). */
  readonly icon?: IconName;
  /** A ação laranja da página é outra: este fica cinza, no mesmo lugar e do mesmo tamanho. */
  readonly neutral?: boolean;
}

/** Os itens de menu marcados com `dock`, na ordem do menu, vistos da página `url`. Um lugar aceso só. */
export function dockPlaces(
  items: readonly Pick<
    NavItem,
    'route' | 'exactMatch' | 'activeAlso' | 'children' | 'glyph' | 'dock'
  >[],
  url: string,
): DockPlace[] {
  const path = url.split(/[?#]/, 1)[0];
  return items.flatMap((item): DockPlace[] => {
    const own = dockPlaces(item.children?.filter((child) => child.dock) ?? [], url);
    const rest = item.children?.filter((child) => !child.dock);
    const route = item.route ?? rest?.[0]?.route;
    if (!item.dock || !item.glyph || !route) return own;
    return [
      {
        label: item.dock,
        icon: item.glyph,
        route,
        active: isNavItemActive({ ...item, children: rest }, url),
        current: path === route,
      },
      ...own,
    ];
  });
}

const PLACE = 'place flex h-13 items-center justify-center rounded-full';
const PLACE_ON = `${PLACE} flex-none bg-black pl-3 pr-3.5 @max-[18.75rem]:px-2.5 @max-[17.5rem]:px-2 text-white dark:bg-white dark:text-black`;
const PLACE_OFF = `${PLACE} min-w-0 flex-1 text-fg-soft hover:text-fg`;

/**
 * A barra flutuante de baixo, no alcance do polegar: os lugares principais, Menu e a ação laranja.
 * Só ícones; o lugar atual abre numa pílula com o ícone e o nome. Não sabe de papel, de rota nem de casca:
 * quem a usa entrega os lugares prontos (`dockPlaces`) e a posiciona (`absolute` ou `fixed`, com
 * z-index, que é o que segura o véu atrás dela). A altura que ela ocupa é `DOCK_SPACE`. Sem lugar
 * nenhum, ela encolhe até o botão do Menu.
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
      class="mx-auto flex w-full max-w-120 items-center justify-center gap-2 px-3 max-[379px]:gap-1.5 max-[379px]:px-2 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <nav
        [attr.aria-label]="ariaLabel()"
        class="bar pointer-events-auto flex h-15.5 rounded-full p-1.25 shadow-xl"
        [class]="places().length ? '@container min-w-0 flex-1' : 'flex-none'"
      >
        @for (place of places(); track place.route) {
          <a
            [routerLink]="place.route"
            [class]="place.active ? on : off"
            [attr.aria-label]="place.label"
            [attr.aria-current]="place.current ? 'page' : place.active ? 'true' : null"
            [attr.data-dock-place]="place.route"
          >
            <app-icon [name]="place.icon" [size]="24" />
            <span class="name" [class.open]="place.active" aria-hidden="true"
              ><span class="text-dock @max-[17.5rem]:text-sm font-semibold">{{ place.label }}</span></span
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
            ><span class="text-dock @max-[17.5rem]:text-sm font-semibold">Menu</span></span
          >
        </button>
      </nav>

      @if (action(); as act) {
        @if (act.route; as route) {
          <a
            [routerLink]="route"
            [class]="actionClass()"
            [attr.aria-label]="act.label"
            data-dock-action
          >
            <app-icon [name]="act.icon ?? 'plus'" [size]="28" />
          </a>
        } @else {
          <button
            #round
            type="button"
            [class]="actionClass()"
            [attr.aria-label]="act.label"
            (click)="actionClick.emit(round)"
            data-dock-action
          >
            <app-icon [name]="act.icon ?? 'plus'" [size]="28" />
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
    /* Telefone estreito com a ação ao lado: o desenho e o nome ficam, o respiro é que encolhe. */
    @container (max-width: 17.5rem) {
      .name.open > span {
        padding-inline: 0.25rem 0;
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
  /** Leva o botão: é a ele que o foco volta quando a ação abre um menu. */
  readonly actionClick = output<HTMLElement>();

  /** A página não é de nenhum lugar da barra: ela veio do Menu, e é ele que fica marcado. */
  protected readonly elsewhere = computed(() => !this.places().some((place) => place.active));

  protected readonly on = PLACE_ON;
  protected readonly off = PLACE_OFF;
  protected readonly actionClass = computed(
    () =>
      'press pointer-events-auto grid size-15.5 shrink-0 place-items-center rounded-full shadow-xl ' +
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400 ' +
      (this.action()?.neutral
        ? 'bg-surface-strong text-fg'
        : 'bg-primary-500 text-white hover:bg-primary-600'),
  );
}
