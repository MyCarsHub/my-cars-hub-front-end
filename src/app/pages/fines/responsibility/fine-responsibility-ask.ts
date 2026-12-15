import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FineListItem } from '../../../types/fine.types';
import { responsibilityRowLine } from './fine-responsibility';

/**
 * FEAT-0658 — a pergunta "Quem vai assumir esta multa?" na linha da lista (tela 25). A linha
 * inteira abre a multa; o botão só abre a escolha, então o clique e o teclado não sobem.
 */
@Component({
  selector: 'app-fine-responsibility-ask',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-start gap-0.5 mt-2', 'data-responsibility-ask': '' },
  template: `
    <span class="text-sm font-semibold text-fg">Quem vai assumir esta multa?</span>
    <small class="text-sm text-fg-subtle">{{ line() }}</small>
    <button
      type="button"
      aria-haspopup="dialog"
      data-responsibility-choose
      class="-my-1.5 inline-flex min-h-11 items-center p-0 text-sm font-semibold underline underline-offset-2
             text-primary-700 dark:text-primary-400 rounded
             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
      (click)="onChoose($event)"
      (keydown.enter)="$event.stopPropagation()"
      (keydown.space)="$event.stopPropagation()"
    >
      Escolher quem assume
    </button>
  `,
})
export class FineResponsibilityAsk {
  readonly fine = input.required<Pick<FineListItem, 'rental'>>();
  readonly driverName = input<string | null>(null);
  readonly choose = output<void>();

  protected readonly line = computed(() => responsibilityRowLine(this.fine(), this.driverName()));

  protected onChoose(event: Event): void {
    event.stopPropagation();
    this.choose.emit();
  }
}
