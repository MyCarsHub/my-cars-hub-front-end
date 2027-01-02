import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { Button } from '../core/button/button';

/**
 * Rodapé das folhas de repasse: a ação laranja, de ponta a ponta (quem fecha é o X). O motivo de não
 * salvar entra por projeção, em cima do botão: o rodapé é fixo, então ele aparece mesmo com a folha
 * rolada.
 */
@Component({
  selector: 'app-sheet-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button],
  host: { class: 'flex flex-col gap-3 pt-3' },
  template: `
    <ng-content />
    <button
      type="button"
      full
      data-sheet-save
      [appButton]="disabled() ? 'neutral' : 'primary'"
      [phase]="busy() ? 'busy' : 'idle'"
      [disabled]="disabled()"
      (click)="confirmed.emit()"
    >{{ label() }}</button>
  `,
})
export class SheetActions {
  readonly label = input.required<string>();
  readonly busy = input(false);
  readonly disabled = input(false);
  readonly confirmed = output<void>();
}
