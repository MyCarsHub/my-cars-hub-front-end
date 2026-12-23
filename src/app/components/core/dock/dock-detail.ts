import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { Icon } from '../icon/icon';
import type { IconName } from '../icon/icon-set';

const ROUND =
  'press grid size-13 flex-none place-items-center rounded-full text-fg ' +
  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-400';

/**
 * A barra de baixo no detalhe de um registro: voltar, a ação principal da página e os 3 pontos.
 * Sem ação principal, o voltar ganha o nome da lista e a barra encolhe até o conteúdo. Ocupa a mesma
 * altura do `app-dock` (`DOCK_SPACE`); quem a usa a posiciona.
 */
@Component({
  selector: 'app-dock-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'pointer-events-none block' },
  template: `
    <div
      class="absolute inset-x-0 -top-3.5 bottom-0 -z-10 bg-linear-to-t from-canvas from-60% to-transparent md:hidden"
      aria-hidden="true"
    ></div>
    <div
      class="mx-auto flex w-full max-w-120 justify-center px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <nav
        aria-label="Esta página"
        class="bar pointer-events-auto flex h-16 min-w-0 items-center gap-1 rounded-full p-1.5 shadow-xl"
        [class.w-full]="action()"
      >
        <button
          type="button"
          [class]="action() ? round : named"
          [attr.aria-label]="backLabel()"
          (click)="back.emit()"
          data-dock-back
        >
          <app-icon name="chevron-left" [size]="24" />
          @if (!action()) {
            <span class="min-w-0 truncate text-bar" aria-hidden="true">{{ backName() }}</span>
          }
        </button>
        @if (action(); as label) {
          <button
            type="button"
            class="press flex h-13 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-2.5
                   text-bar font-medium focus-visible:outline-2
                   focus-visible:outline-offset-2 focus-visible:outline-primary-400"
            [class]="quiet() ? 'bg-fg text-canvas' : 'bg-primary-500 text-white hover:bg-primary-600'"
            (click)="act.emit()"
            data-dock-action
          >
            @if (icon(); as name) {
              <app-icon [name]="name" [size]="20" />
            }
            <span class="min-w-0 truncate">{{ label }}</span>
          </button>
        }
        @if (menuLabel(); as label) {
          <button
            #dots
            type="button"
            [class]="round"
            [attr.aria-label]="label"
            aria-haspopup="menu"
            (click)="menu.emit(dots)"
            data-dock-dots
          >
            <app-icon name="more" [size]="24" />
          </button>
        }
      </nav>
    </div>
  `,
  styles: `
    .bar {
      background: var(--color-surface);
    }
    :host-context(.dark) .bar {
      background: color-mix(in srgb, var(--color-surface-strong) 40%, var(--color-surface));
    }
  `,
})
export class DockDetail {
  /** O que o voltar diz a quem não vê a tela ("Voltar para Veículos"). */
  readonly backLabel = input.required<string>();
  /** O nome curto ao lado da seta ("Veículos"), quando não há ação principal. */
  readonly backName = input.required<string>();
  readonly action = input<string | null>(null);
  readonly icon = input<IconName | null>(null);
  /** Ação de só olhar: botão claro no lugar do laranja. */
  readonly quiet = input(false);
  /** Nome do menu de 3 pontos; sem ele, a página não tem menu. */
  readonly menuLabel = input<string | null>(null);

  readonly back = output<void>();
  readonly act = output<void>();
  /** Leva o próprio botão: o foco volta a ele quando o menu fecha. */
  readonly menu = output<HTMLElement>();

  protected readonly round = ROUND;
  protected readonly named =
    'press flex h-13 min-w-0 items-center gap-1.5 rounded-full pr-4.5 pl-3 text-fg ' +
    'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-400';
}
