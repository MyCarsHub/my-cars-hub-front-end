import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { AlertBanner } from '../../alert-banner/alert-banner';

/**
 * A edição não conseguiu ler o registro: ocupa o lugar do formulário inteiro. Um formulário em
 * branco com "Salvar" gravaria vazio por cima do que está no servidor (FIX-0983).
 */
@Component({
  selector: 'app-load-failed',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner],
  host: { class: 'block space-y-4' },
  template: `
    <app-alert-banner variant="error" [message]="message()" />
    <div class="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3">
      @if (canGoBack()) {
        <button
          type="button"
          data-load-back
          (click)="back.emit()"
          class="w-full sm:w-auto min-h-12 px-5 py-3 rounded-button text-base font-medium text-fg-soft bg-surface
                 border border-edge hover:bg-surface-muted focus:outline-none focus-visible:ring-2
                 focus-visible:ring-primary-400"
        >
          Voltar
        </button>
      }
      <button
        type="button"
        data-load-retry
        (click)="retry.emit()"
        class="w-full sm:w-auto min-h-12 px-5 py-3 rounded-button text-base font-semibold bg-primary-500 text-white
               hover:bg-primary-600 shadow-sm focus:outline-none focus-visible:ring-2
               focus-visible:ring-primary-400 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        Tentar de novo
      </button>
    </div>
  `,
})
export class LoadFailed {
  /** Por que a leitura falhou, já em português. */
  readonly message = input.required<string>();
  /** Desligado quando o que falhou é só uma parte da página: não há de onde voltar. */
  readonly canGoBack = input(true);
  readonly retry = output<void>();
  readonly back = output<void>();
}
