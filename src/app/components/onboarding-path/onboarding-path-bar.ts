import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { ONBOARDING_TOTAL } from './onboarding-path';

type Segment = 'done' | 'current' | 'todo';

/**
 * `page` = solto na página (segmento sobre o fundo); `card` = dentro de um cartão; `onboarding` =
 * o topo da tela "Criar sua conta" e do bem-vindo (pranchas `OnbUnConta` e `OnbUnBemVindo`):
 * segmentos primeiro, em laranja até o passo atual, e o nome do passo / "Passo X de 4" embaixo.
 */
export type OnboardingPathBarVariant = 'page' | 'card' | 'onboarding';

/**
 * A barra do caminho de 4 passos, como nas pranchas `OnbUnCarro` (topo do 1º carro: "Passo 2 de
 * 4" / "Cadastrar o 1º carro") e `OnbUnProx*` (dentro do cartão: "Comece por aqui" / "Passo 3 de
 * 4"). Passos feitos em verde, o atual em laranja sólido, os que faltam no tom do fundo. Também
 * o topo da tela de onboarding (variante `onboarding`): uma barra só para o caminho todo.
 *
 * Não é o `app-step-progress`: aquele conta os cards de uma tela de criação ("Etapa X de N",
 * "% concluído") e fica preso no topo; esta conta o caminho da empresa e não prende.
 */
@Component({
  selector: 'app-onboarding-path-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ob-bar',
    '[class.ob-bar--card]': "variant() === 'card'",
    '[class.ob-bar--onboarding]': 'onboarding()',
    // Na variante `onboarding` o papel de barra fica nos segmentos, não no host.
    '[attr.role]': "onboarding() ? null : 'progressbar'",
    '[attr.aria-valuemin]': 'onboarding() ? null : 0',
    '[attr.aria-valuemax]': 'onboarding() ? null : total()',
    '[attr.aria-valuenow]': 'onboarding() ? null : doneCount()',
    '[attr.aria-label]': 'onboarding() ? null : label()',
    '[attr.aria-valuetext]': 'onboarding() ? null : valueText()',
  },
  template: `
    @if (onboarding()) {
      <div
        class="flex items-center gap-1.5 mb-5"
        role="progressbar"
        [attr.aria-valuenow]="step()"
        aria-valuemin="1"
        [attr.aria-valuemax]="total()"
        [attr.aria-label]="label()"
      >
        @for (filled of filledSegments(); track $index) {
          <div
            class="h-1.5 flex-1 rounded-full transition-colors duration-500 ease-out"
            [class]="filled ? 'bg-primary-500' : 'bg-gray-200 dark:bg-canvas'"
          ></div>
        }
      </div>

      <div class="flex items-center justify-between gap-3">
        <span class="text-sm font-semibold text-gray-800 dark:text-fg-body">{{ leading() }}</span>
        <span class="text-xs font-medium text-gray-500 dark:text-fg-subtle tabular-nums">{{ trailing() }}</span>
      </div>
    } @else {
      <div class="ob-h">
        <span>{{ leading() }}</span>
        <span
          ><b>{{ trailing() }}</b></span
        >
      </div>
      <div class="ob-b" aria-hidden="true">
        @for (s of segments(); track $index) {
          <i [class]="s"></i>
        }
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    :host(.ob-bar--onboarding) { display: block; }
    .ob-h { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
    .ob-h span:first-child {
      font-size: 13px; line-height: 20px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase;
      color: var(--color-fg-subtle);
    }
    .ob-h span:last-child { font-size: 14px; line-height: 20px; color: var(--color-fg-body); text-align: right; }
    .ob-h b { font-weight: 700; }
    .ob-b { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
    .ob-b i { display: block; height: 10px; border-radius: 5px; background: var(--ob-track, var(--color-surface)); }
    /* A cor do vazio vai por variável: escrita aqui, venceria a do feito e a do atual. */
    :host(.ob-bar--card) { --ob-track: var(--color-canvas); }
    :host(.ob-bar--card) .ob-b i { height: 8px; border-radius: 4px; }
    .ob-b i.done { background: var(--color-success-500); }
    .ob-b i.current { background: var(--color-primary-500); }
    /* Visual novo: os feitos e o atual se enchem, um depois do outro (a barra de 4 da prancha FolhaEnviando). */
    :host-context(.ui-next) .ob-b i:is(.done, .current) {
      transform-origin: left center;
      animation: bar-grow 340ms var(--ease-ios) backwards;
    }
    :host-context(.ui-next) .ob-b i:nth-child(1) { animation-delay: 160ms; }
    :host-context(.ui-next) .ob-b i:nth-child(2) { animation-delay: 230ms; }
    :host-context(.ui-next) .ob-b i:nth-child(3) { animation-delay: 300ms; }
    :host-context(.ui-next) .ob-b i:nth-child(n + 4) { animation-delay: 370ms; }
    @media (prefers-reduced-motion: reduce) {
      :host-context(.ui-next) .ob-b i:is(.done, .current) { animation: none; }
    }
  `,
})
export class OnboardingPathBar {
  /** O passo atual, de 1 a 4; 5 = os 4 feitos ("Caminho completo"). */
  readonly step = input.required<number>();
  readonly leading = input.required<string>();
  readonly trailing = input.required<string>();
  /** Nome acessível ("Primeiros passos", "Comece por aqui"). */
  readonly label = input.required<string>();
  readonly valueText = input.required<string>();
  readonly variant = input<OnboardingPathBarVariant>('page');

  /**
   * Segments of the bar. The company path is always 4 (`ONBOARDING_TOTAL`); "Adicionar
   * locadora" passes 4 or 5, and the bar follows when the payer changes.
   */
  readonly segmentCount = input<number>(ONBOARDING_TOTAL);
  protected readonly total = computed(() => this.segmentCount());
  protected readonly onboarding = computed(() => this.variant() === 'onboarding');

  protected readonly doneCount = computed(() =>
    Math.min(Math.max(this.step() - 1, 0), this.total()),
  );

  protected readonly segments = computed<Segment[]>(() =>
    Array.from({ length: this.total() }, (_, i) =>
      i < this.step() - 1 ? 'done' : i === this.step() - 1 ? 'current' : 'todo',
    ),
  );

  /** Variante `onboarding`: do 1º ao passo atual, todos cheios. */
  protected readonly filledSegments = computed(() =>
    Array.from({ length: this.total() }, (_, i) => i < this.step()),
  );
}
