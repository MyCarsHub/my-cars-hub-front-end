import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';

const ACTION =
  'flex-none inline-flex items-center justify-center min-h-12 px-5 rounded-full ' +
  'bg-primary-500 text-white text-base font-semibold no-underline ' +
  'transition-[transform,opacity] duration-150 ease-out active:scale-[0.97] active:opacity-80 ' +
  'motion-reduce:transition-none motion-reduce:active:scale-100 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400 ' +
  'disabled:opacity-55 disabled:cursor-default';

/**
 * Barra presa ao rodapé, só abaixo de `lg` (no computador a mesma ação mora no herói).
 * À esquerda, o que a página projetar (rótulo e valor do estado); à direita, uma ação
 * principal: link (`actionLink`) ou botão (`actionClick`). Sem `actionLabel`, só o conteúdo.
 *
 * `sticky bottom-0`: o conteúdo do app rola num contêiner (`data-main-scroller`), e é nele
 * que a barra se prende; assim ela não cobre o fim da página como um `fixed` cobriria.
 * O respiro de baixo soma a área segura do iPhone.
 */
@Component({
  selector: 'app-sticky-action-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: {
    class:
      'lg:hidden block sticky bottom-0 z-20 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-canvas ' +
      // Em cima da barra de baixo, a área segura já é dela.
      'next:pb-[var(--action-bar-pb,max(1rem,env(safe-area-inset-bottom)))]',
  },
  styles: `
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
    <div
      class="flex items-center justify-between gap-3 rounded-3xl bg-surface py-2.5 pl-4 pr-2.5"
      role="region"
      [attr.aria-label]="ariaLabel()"
    >
      <div class="flex min-w-0 flex-col">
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
  readonly actionClick = output<void>();

  protected readonly actionClass = ACTION;
  /** Desligada, a ação vira um botão `disabled`: um link sem destino ainda navegaria no toque. */
  protected readonly enabledLink = computed(() => (this.actionDisabled() ? null : this.actionLink()));
}
