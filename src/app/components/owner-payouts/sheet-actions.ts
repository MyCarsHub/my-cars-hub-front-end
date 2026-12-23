import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { UiNext } from '../../services/ui-next.service';
import { Button } from '../core/button/button';

/**
 * Rodapé das folhas de repasse: "Cancelar" e a ação laranja (no visual novo só ela, de ponta a
 * ponta: quem fecha é o X). O motivo de não salvar entra por
 * projeção, em cima do botão: o rodapé é fixo, então ele aparece mesmo com a folha rolada.
 */
@Component({
  selector: 'app-sheet-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button],
  host: { class: 'flex flex-col gap-3 pt-3' },
  template: `
    <ng-content />
    @if (next()) {
    <button
      type="button"
      full
      data-sheet-save
      [appButton]="disabled() ? 'neutral' : 'primary'"
      [phase]="busy() ? 'busy' : 'idle'"
      [disabled]="disabled()"
      (click)="confirmed.emit()"
    >{{ label() }}</button>
    } @else {
    <div class="flex flex-col-reverse lg:flex-row lg:justify-end gap-2 lg:gap-3">
    <button
      type="button"
      (click)="cancelled.emit()"
      [disabled]="busy()"
      class="press w-full lg:w-auto min-h-12 px-5 rounded-xl text-sm font-semibold text-fg-soft bg-surface-sunken dark:bg-canvas
             hover:text-fg disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
    >Cancelar</button>
    <button
      type="button"
      data-sheet-save
      (click)="confirmed.emit()"
      [disabled]="busy() || disabled()"
      class="press w-full lg:w-auto min-h-12 px-6 rounded-xl text-sm font-semibold text-white bg-primary-500 hover:bg-primary-600
             shadow-sm disabled:opacity-60 transition-colors duration-150
             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
    >{{ busy() ? 'Salvando…' : label() }}</button>
    </div>
    }
  `,
})
export class SheetActions {
  protected readonly next = inject(UiNext).on;
  readonly label = input.required<string>();
  readonly busy = input(false);
  readonly disabled = input(false);
  readonly cancelled = output<void>();
  readonly confirmed = output<void>();
}
