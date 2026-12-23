import { ChangeDetectionStrategy, Component, computed, input, model, output, viewChild } from '@angular/core';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { BannerInView } from '../../../components/alert-banner/banner-in-view';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { DateField } from '../../../components/core/date-field/date-field';
import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { SheetAmount } from '../../../components/core/sheet-amount/sheet-amount';
import type { Fine } from '../../../types/fine.types';
import { formatPersonName, formatPlate } from '../../../utils/display-format';

/** "Marcar como paga?" no visual novo (prancha PopMulta): o valor, de quem é e a data. */
@Component({
  selector: 'app-fine-pay-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner, BannerInView, BottomSheet, Button, DateField, Icon, KvList, SheetAmount],
  template: `
    <app-bottom-sheet title="Marcar como paga?" [hideTitle]="true" [closable]="false" [busy]="busy()" (closed)="closed.emit()">
      <div class="text-center">
        <p class="text-xl font-semibold text-fg" aria-hidden="true">Marcar como paga?</p>
        <app-sheet-amount class="mt-4" [cents]="fine().amountCents" />
        <p class="mt-1 line-clamp-2 text-base text-fg-muted" data-pay-description>{{ fine().description }}</p>
      </div>
      <div class="mt-5 rounded-inner bg-canvas" data-pay-facts>
        <dl appKvList dense>
          @if (plateText(); as text) {
            <div><dt>Carro</dt><dd class="whitespace-nowrap">{{ text }}</dd></div>
          }
          <div><dt>Motorista</dt><dd>{{ driver() || 'Não informado' }}</dd></div>
        </dl>
        <div class="px-card pb-4">
          <app-date-field label="Data do pagamento" controlId="pay-date" hint="Em branco, vale a data de hoje."
            [required]="false" [message]="null" [disabled]="busy()" [(value)]="date" />
        </div>
      </div>
      @if (error(); as message) {
        <app-alert-banner appInView class="mt-4" variant="error" [message]="message" />
      }
      <!-- O foco abre no Voltar: o campo de data abriria o calendário sem ninguém pedir. -->
      <div sheetFooter class="flex flex-wrap-reverse gap-2">
        <button type="button" appButton="neutral" class="min-w-fit grow basis-2/5" data-autofocus data-action="cancel-pay"
          [disabled]="busy()" (click)="requestClose()">Voltar</button>
        <button type="button" appButton="positive" class="min-w-fit grow basis-2/5" data-action="confirm-pay"
          [phase]="busy() ? 'busy' : 'idle'" (click)="confirmed.emit()"><app-icon name="check" [size]="20" /> Marcar paga</button>
      </div>
    </app-bottom-sheet>
  `,
})
export class FinePaySheet {
  readonly fine = input.required<Fine>();
  readonly plate = input<string | null>(null);
  readonly driverName = input<string | null>(null);
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly date = model('');

  readonly confirmed = output<void>();
  readonly closed = output<void>();

  private readonly sheet = viewChild.required(BottomSheet);
  protected readonly plateText = computed(() => (this.plate() ? formatPlate(this.plate()) : ''));
  protected readonly driver = computed(() => formatPersonName(this.driverName() ?? ''));

  requestClose(force = false): void {
    this.sheet().requestClose(force);
  }
}
