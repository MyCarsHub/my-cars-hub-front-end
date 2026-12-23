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
    '[class.rc-evo--list]': "tone() === 'checklist'",
    role: 'progressbar',
    'aria-valuemin': '0',
    '[attr.aria-label]': 'label()',
    '[attr.aria-valuemax]': 'progress().total',
    '[attr.aria-valuenow]': 'progress().done',
    '[attr.aria-valuetext]': 'valueText()',
  },
  template: `
    <div class="rc-evh">
      <span>{{ word() }} {{ progress().step }} de {{ progress().total }}{{ step() && ': ' + step() }}</span>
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
  /**
   * O nome do passo atual, quando a barra conta um caminho e não os cards da tela (o 1º carro):
   * "Passo 2 de 4: Cadastrar o 1º carro".
   */
  readonly step = input('');
  /**
   * `checklist` = o "Comece por aqui" do Dashboard (canvas de 07/12): a barra não fica presa
   * no topo, diz "Passo X de N", o "% concluído" usa a cor normal do texto e o passo atual é
   * laranja sólido.
   * O padrão (`create`) é o das telas de criação, sem mudança.
   */
  readonly tone = input<'create' | 'checklist'>('create');

  /**
   * "Passo" no checklist (a mesma palavra do onboarding e dos cartões "próximo passo"); "Etapa"
   * nas telas de criação, como sempre foi.
   */
  protected readonly word = computed(() =>
    this.tone() === 'checklist' || this.step() ? 'Passo' : 'Etapa',
  );

  /** Checklist: "Passo 2 de 4", como na prancha `OnbUnDash`. */
  protected readonly valueText = computed(() =>
    this.word() === 'Passo'
      ? `Passo ${this.progress().step} de ${this.progress().total}${this.step() && `: ${this.step()}`}`
      : `${this.progress().done} de ${this.progress().total} cards prontos`,
  );
}
