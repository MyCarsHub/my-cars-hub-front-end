import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Renderer2,
  booleanAttribute,
  computed,
  inject,
  input,
} from '@angular/core';

/**
 * `primary` = a ação laranja, uma por tela · `positive` = entrou dinheiro, aprovou, enviou ·
 * `black` = dentro de um cartão pintado · `contrast` = a ação de um bloco quando a laranja da página
 * já existe · `outline` = a ação de apoio dentro de um cartão neutro.
 */
export type ButtonKind = 'primary' | 'positive' | 'neutral' | 'danger' | 'black' | 'outline' | 'contrast';
export type ButtonPhase = 'idle' | 'busy' | 'done';

const BASE =
  'press relative items-center justify-center rounded-button ' +
  'text-center text-base leading-tight font-semibold select-none focus:outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 ' +
  'focus-visible:ring-offset-canvas';

const KIND: Record<ButtonKind, string> = {
  primary: 'bg-primary-500 text-white hover:bg-primary-600',
  positive: 'bg-emerald-700 text-white hover:bg-emerald-800',
  neutral: 'bg-surface-strong text-fg-body hover:text-fg',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  black: 'bg-black text-white hover:bg-neutral-900',
  contrast: 'bg-fg text-canvas hover:opacity-90',
  outline: 'ring-1 ring-inset ring-edge-field text-fg hover:bg-fg/[0.07]',
};

/**
 * O botão do app, em `button` ou `a`. Ícone é conteúdo, na ordem em que deve aparecer:
 *
 *   <button appButton type="submit" full [phase]="saving() ? 'busy' : 'idle'">Salvar</button>
 *   <a appButton="neutral" routerLink="/veiculos"><app-icon name="car" /> Ver carros</a>
 *
 * Ocupado, o rótulo dá lugar ao anel sem sair do lugar: a largura não pula e o leitor de tela
 * continua lendo o nome. Fora do repouso (e desativado) o clique não chega em ninguém, nem o do
 * Enter num campo do formulário, nem o do `routerLink`, nem o do meio, mas o foco fica.
 */
@Component({
  selector: 'button[appButton], a[appButton]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'hostClass()',
    '[attr.aria-busy]': "phase() === 'busy' ? 'true' : null",
    '[attr.aria-disabled]': "locked() ? 'true' : null",
    '[attr.disabled]': "disabled() && !isLink ? '' : null",
  },
  template: `
    <span
      class="inline-flex min-w-0 items-center justify-center gap-2 transition duration-change ease-ios motion-reduce:transition-none"
      [class]="phase() === 'idle' ? '' : 'scale-90 opacity-0'"
      ><ng-content
    /></span>
    @if (phase() !== 'idle') {
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.25"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        class="absolute inset-0 m-auto transition-opacity duration-change ease-ios starting:opacity-0"
        [class]="phase() === 'busy' ? 'size-8' : 'size-6'"
      >
        @if (phase() === 'busy') {
          <circle
            class="ring"
            cx="12"
            cy="12"
            r="10.5"
            pathLength="100"
            stroke-dasharray="34 100"
          />
        } @else {
          <path
            class="transition-[stroke-dashoffset] duration-enter ease-ios starting:[stroke-dashoffset:100] motion-reduce:transition-none"
            d="M5 12.5l4.7 4.7L19.5 7"
            pathLength="100"
            stroke-dasharray="100"
          />
        }
      </svg>
    }
  `,
  styles: `
    /* O fundo muda junto com o toque: laranja vira verde ao concluir. A duração é a do .press. */
    :host(.press) {
      transition-property: transform, background-color;
    }
    :host([aria-disabled='true']) {
      --press-scale: 1;
    }
    .ring {
      transform-origin: center;
      animation: button-turn 760ms linear infinite;
    }
    @keyframes button-turn {
      to {
        transform: rotate(1turn);
      }
    }
    @keyframes button-breathe {
      50% {
        opacity: 0.35;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .ring {
        animation: button-breathe 1.6s linear infinite;
      }
    }
  `,
})
export class Button {
  /** O tipo mora no próprio atributo: `appButton` sozinho é a ação principal. */
  readonly kind = input<ButtonKind | ''>('', { alias: 'appButton' });
  /** `phase` e não `state`: o `routerLink` já tem uma entrada `state`. */
  readonly phase = input<ButtonPhase>('idle');
  /** Ocupa a linha inteira. */
  readonly full = input(false, { transform: booleanAttribute });
  /** 44px: a ação de uma linha ("Mudar", "Anexar"), ao lado do texto dela. */
  readonly small = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly isLink = this.element.nodeName === 'A';

  protected readonly locked = computed(() => this.disabled() || this.phase() !== 'idle');

  protected readonly hostClass = computed(() => {
    const color = KIND[this.phase() === 'done' ? 'positive' : this.kind() || 'primary'];
    const width = this.full() ? 'flex w-full' : 'inline-flex';
    const cursor = this.disabled() ? 'cursor-not-allowed opacity-50' : 'cursor-pointer';
    const size = this.small() ? 'min-h-11 px-4 py-1.5' : 'min-h-action px-5 py-2';
    return `${BASE} ${size} ${color} ${width} ${cursor}`;
  });

  constructor() {
    // Na CAPTURA: antes do `(click)` de quem usa, do `routerLink` e do envio do formulário. Um
    // ouvinte do `host` não serve, o Angular o junta ao do template e os dois correm.
    // `auxclick` é o botão do meio, que abriria o link em outra aba.
    const renderer = inject(Renderer2);
    for (const click of ['click', 'auxclick']) {
      renderer.listen(this.element, click, (event: Event) => this.stopWhenLocked(event), {
        capture: true,
      });
    }
  }

  private stopWhenLocked(event: Event): void {
    if (!this.locked()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}
