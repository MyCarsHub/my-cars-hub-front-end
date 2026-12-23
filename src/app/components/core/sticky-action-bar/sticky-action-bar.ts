import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiNext } from '../../../services/ui-next.service';
import { DockStore } from '../dock/dock.store';
import { Icon } from '../icon/icon';

const ACTION =
  'flex-none inline-flex items-center justify-center min-h-12 px-5 rounded-full ' +
  'bg-primary-500 text-white text-base font-semibold no-underline ' +
  'transition-[transform,opacity] duration-150 ease-out active:scale-[0.97] active:opacity-80 ' +
  'motion-reduce:transition-none motion-reduce:active:scale-100 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400 ' +
  'disabled:opacity-55 disabled:cursor-default next:min-h-13 next:px-6 next:text-bar next:font-medium';

/**
 * Barra presa ao rodapé, só abaixo de `lg` (no computador a mesma ação mora no herói).
 * À esquerda, o que a página projetar (rótulo e valor do estado); à direita, uma ação
 * principal: link (`actionLink`) ou botão (`actionClick`). Sem `actionLabel`, só o conteúdo.
 *
 * `sticky bottom-0`: o conteúdo do app rola num contêiner (`data-main-scroller`), e é nele
 * que a barra se prende; assim ela não cobre o fim da página como um `fixed` cobriria.
 * O respiro de baixo soma a área segura do iPhone.
 *
 * No visual novo é a mesma pílula flutuante da barra de baixo (`app-dock-detail`), com o voltar à
 * esquerda quando a página dá `backLabel`: é o rodapé das telas de preencher, onde a barra some.
 */
@Component({
  selector: 'app-sticky-action-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink],
  host: {
    class:
      'lg:hidden block sticky bottom-0 z-20 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-canvas ' +
      'next:bg-transparent next:pointer-events-none ' +
      // Em cima da barra de baixo, a área segura já é dela.
      'next:pb-[var(--action-bar-pb,max(1rem,env(safe-area-inset-bottom)))]',
  },
  styles: `
    :host-context(.ui-next) .bar {
      background: var(--color-surface);
    }
    :host-context(.ui-next.dark) .bar {
      background: color-mix(in srgb, var(--color-surface-strong) 40%, var(--color-surface));
    }
    @media (prefers-reduced-motion: no-preference) {
      :host {
        animation: sticky-bar-rise 0.35s cubic-bezier(0.2, 0.8, 0.2, 1) both;
      }
    }
    @keyframes sticky-bar-rise {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
    }
  `,
  template: `
    @if (next()) {
      <div
        class="absolute inset-x-0 -top-3.5 bottom-0 -z-10 bg-linear-to-t from-canvas from-60% to-transparent"
        aria-hidden="true"
      ></div>
    }
    <div
      class="bar flex items-center justify-between gap-3 rounded-3xl bg-surface py-2.5 pl-4 pr-2.5
             next:pointer-events-auto next:mx-auto next:min-h-16 next:max-w-120 next:gap-1
             next:rounded-full next:p-1.5 next:shadow-xl"
      [class]="next() && !backLabel() ? 'pl-5!' : ''"
      role="region"
      [attr.aria-label]="ariaLabel()"
    >
      @if (next() && backLabel(); as label) {
        <button
          type="button"
          class="press grid size-13 flex-none place-items-center rounded-full text-fg
                 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-400"
          [attr.aria-label]="label"
          (click)="back.emit()"
          data-back
        >
          <app-icon name="chevron-left" [size]="24" />
        </button>
      }
      <div class="flex min-w-0 flex-col next:flex-1">
        <ng-content />
      </div>
      @if (actionLabel(); as label) {
        @if (enabledLink(); as link) {
          <a
            [class]="actionClass"
            [routerLink]="link"
            data-action
          >
            {{ label }}
          </a>
        } @else {
          <button
            type="button"
            [class]="actionClass"
            [disabled]="actionDisabled()"
            (click)="actionClick.emit()"
            data-action
          >
            {{ label }}
          </button>
        }
      }
    </div>
  `,
})
export class StickyActionBar {
  readonly actionLabel = input<string | null>(null);
  /** Destino do `routerLink`. Sem ele, a ação é um botão que emite `actionClick`. */
  readonly actionLink = input<string | readonly unknown[] | null>(null);
  readonly actionDisabled = input(false, { transform: booleanAttribute });
  readonly ariaLabel = input('Ação principal');
  /** Só no visual novo: o voltar da página ("Voltar para Aluguéis"), dentro da barra. */
  readonly backLabel = input<string | null>(null);
  /** A página não tem para onde voltar (o 1º carro): o voltar do topo também não aparece. */
  readonly noWayBack = input(false);
  readonly actionClick = output<void>();
  readonly back = output<void>();

  protected readonly next = inject(UiNext).on;
  protected readonly actionClass = ACTION;
  private readonly dock = inject(DockStore);

  constructor() {
    effect((onCleanup) => {
      if (!this.next() || !(this.backLabel() || this.noWayBack())) return;
      this.dock.footerBack.set(true);
      onCleanup(() => this.dock.footerBack.set(false));
    });
  }

  /** Desligada, a ação vira um botão `disabled`: um link sem destino ainda navegaria no toque. */
  protected readonly enabledLink = computed(() => (this.actionDisabled() ? null : this.actionLink()));
}
