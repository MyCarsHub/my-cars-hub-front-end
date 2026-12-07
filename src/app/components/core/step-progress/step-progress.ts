import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';

import { CreateProgress } from './progress';

/**
 * A barra de etapas das telas de criação ("Etapa X de N", "N% concluído", um segmento por card),
 * presa no topo do conteúdo enquanto a página rola. O próprio elemento é a barra (o `sticky`
 * precisa ser filho direto da coluna da página). A conta vem de `createProgress`.
 */
@Component({
  selector: 'app-step-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './step-progress.css',
  // Sem encapsulamento, como a folha do Novo aluguel de onde as classes `rc-ev*` saíram.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'rc-evo',
    role: 'progressbar',
    'aria-valuemin': '0',
    '[attr.aria-label]': 'label()',
    '[attr.aria-valuemax]': 'progress().total',
    '[attr.aria-valuenow]': 'progress().done',
    '[attr.aria-valuetext]': 'valueText()',
  },
  template: `
    <div class="rc-evh">
      <span>Etapa {{ progress().step }} de {{ progress().total }}</span>
      <span
        ><b>{{ progress().percent }}%</b> concluído</span
      >
    </div>
    <div class="rc-evb" aria-hidden="true">
      @for (s of progress().segments; track $index) {
        <i [class]="s"></i>
      }
    </div>
  `,
})
export class StepProgress {
  readonly progress = input.required<CreateProgress>();
  /** Nome acessível da barra ("Progresso do aluguel"). */
  readonly label = input.required<string>();

  protected readonly valueText = computed(
    () => `${this.progress().done} de ${this.progress().total} cards prontos`,
  );
}
