import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PageCard } from '../../../components/core/page-card/page-card';
import { Fine } from '../../../types/fine.types';
import { fineRights } from '../fine-rights';
import { FineNextAction, fineNextStep } from './fine-detail-model';
import { readerStep } from './fine-reader-view';

/**
 * Próximo passo (canvas MultRedDetalhe): uma frase e UM botão laranja. Sem barra de passos —
 * o histórico mostra o caminho. Multa paga ou cancelada: só a frase.
 */
@Component({
  selector: 'app-fine-next-step',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard],
  host: { class: 'block' },
  template: `
    <app-page-card title="Próximo passo">
      <div class="px-4 pb-4 flex flex-col gap-4" data-fine-next-step>
        <p class="text-[15px] leading-normal text-fg-body">{{ step().text }}</p>
        @if (step().action; as action) {
          <button
            type="button"
            [attr.data-next-action]="action"
            [attr.aria-haspopup]="action === 'open-charge' ? null : 'dialog'"
            (click)="act.emit(action)"
            class="press press-soft w-full min-h-12 inline-flex items-center justify-center rounded-xl px-5
                   bg-primary-500 hover:bg-primary-600 text-white text-[15px] font-semibold
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
          >
            {{ step().button }}
          </button>
        }
      </div>
    </app-page-card>
  `,
})
export class FineNextStep {
  readonly fine = input.required<Fine>();
  readonly act = output<FineNextAction>();

  private readonly can = fineRights();
  protected readonly step = computed(() => readerStep(this.fine(), fineNextStep(this.fine()), this.can));
}
