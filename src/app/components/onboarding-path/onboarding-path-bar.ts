import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { ONBOARDING_TOTAL } from './onboarding-path';

type Segment = 'done' | 'current' | 'todo';

/**
 * A barra do caminho de 4 passos, como nas pranchas `OnbUnCarro` (topo do 1º carro: "Passo 2 de
 * 4" / "Cadastrar o 1º carro") e `OnbUnProx*` (dentro do cartão: "Comece por aqui" / "Passo 3 de
 * 4"). Passos feitos em verde, o atual em laranja sólido, os que faltam no tom do fundo.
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
    role: 'progressbar',
    'aria-valuemin': '0',
    '[attr.aria-valuemax]': 'total',
    '[attr.aria-valuenow]': 'doneCount()',
    '[attr.aria-label]': 'label()',
    '[attr.aria-valuetext]': 'valueText()',
  },
  template: `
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
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    .ob-h { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
    .ob-h span:first-child {
      font-size: 13px; line-height: 20px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase;
      color: var(--color-fg-subtle);
    }
    .ob-h span:last-child { font-size: 14px; line-height: 20px; color: var(--color-fg-body); text-align: right; }
    .ob-h b { font-weight: 700; }
    .ob-b { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
    .ob-b i { display: block; height: 10px; border-radius: 5px; background: var(--color-surface); }
    :host(.ob-bar--card) .ob-b i { height: 8px; border-radius: 4px; background: var(--color-canvas); }
    .ob-b i.done { background: var(--color-success-500); }
    .ob-b i.current { background: var(--color-primary-500); }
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
  /** `page` = solto na página (segmento sobre o fundo); `card` = dentro de um cartão. */
  readonly variant = input<'page' | 'card'>('page');

  protected readonly total = ONBOARDING_TOTAL;

  protected readonly doneCount = computed(() =>
    Math.min(Math.max(this.step() - 1, 0), ONBOARDING_TOTAL),
  );

  protected readonly segments = computed<Segment[]>(() =>
    Array.from({ length: ONBOARDING_TOTAL }, (_, i) =>
      i < this.step() - 1 ? 'done' : i === this.step() - 1 ? 'current' : 'todo',
    ),
  );
}
