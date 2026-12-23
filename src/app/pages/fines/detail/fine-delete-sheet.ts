import { ChangeDetectionStrategy, Component, input, output, viewChild } from '@angular/core';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';

/** "Excluir a multa?" no visual novo (prancha PopMulta): o selo vermelho e a pergunta. */
@Component({
  selector: 'app-fine-delete-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, Icon],
  template: `
    <app-bottom-sheet title="Excluir a multa?" [hideTitle]="true" dialogRole="alertdialog" [closable]="false" [busy]="busy()"
      (closed)="cancelled.emit()">
      <div class="flex flex-col items-center gap-3.5 pt-2 text-center">
        <span class="grid size-24 place-items-center rounded-full bg-rose-700 text-white" data-delete-seal>
          <app-icon name="trash" [size]="40" />
        </span>
        <p class="text-2xl font-bold tracking-tight text-fg" aria-hidden="true">Excluir a multa?</p>
        <p class="text-base text-pretty text-fg-muted">
          {{ hasDriver() ? 'Ela sai da lista e do extrato do motorista.' : 'Ela sai da lista.' }} Não dá para desfazer.
        </p>
      </div>
      <div sheetFooter class="flex flex-wrap-reverse gap-2 pt-4">
        <button type="button" appButton="neutral" class="min-w-fit grow basis-2/5" data-autofocus data-action="cancel-delete"
          [disabled]="busy()" (click)="back()">Voltar</button>
        <button type="button" appButton="danger" class="min-w-fit grow basis-2/5" data-action="confirm-delete"
          [phase]="busy() ? 'busy' : 'idle'" (click)="confirmed.emit()">Excluir</button>
      </div>
    </app-bottom-sheet>
  `,
})
export class FineDeleteSheet {
  readonly hasDriver = input(false);
  readonly busy = input(false);

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  private readonly sheet = viewChild.required(BottomSheet);

  protected back(): void {
    this.sheet().requestClose();
  }
}
