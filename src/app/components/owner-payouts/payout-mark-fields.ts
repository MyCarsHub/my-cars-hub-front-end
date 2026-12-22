import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { applyPtBrMoneyMask } from '../../utils/ptbr-money-mask';

/**
 * Valor repassado e dia do Pix: os mesmos campos em "Marcar como repassado" e "Editar repasse".
 * O valor guarda texto pt-BR; `withAmount=false` no total negativo, que não tem Pix.
 */
@Component({
  selector: 'app-payout-mark-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  template: `
    @if (withAmount()) {
      <div class="flex flex-col gap-1.5">
        <label for="mark-amount" class="text-sm font-medium text-fg-soft">Valor repassado</label>
        <div class="relative">
          <span class="absolute inset-y-0 left-3 flex items-center text-base text-fg-subtle" aria-hidden="true">R$</span>
          <input
            id="mark-amount"
            data-mark-amount
            inputmode="decimal"
            autocomplete="off"
            [value]="amount()"
            (input)="onAmount($event)"
            [attr.aria-invalid]="!!errors().amount"
            aria-describedby="mark-amount-hint"
            class="w-full min-h-12 pl-10 pr-3 text-base tabular-nums border border-edge-field rounded-xl bg-surface text-fg
                   focus:outline-none focus:ring-2 focus:ring-primary-400"
          />
        </div>
        <p id="mark-amount-hint" class="text-xs" [class]="errors().amount ? 'text-rose-700 dark:text-rose-300' : 'text-fg-subtle'">
          {{ errors().amount ?? amountHint() }}
        </p>
      </div>
    }
    <div class="flex flex-col gap-1.5">
      <label for="mark-date" class="text-sm font-medium text-fg-soft">Dia do Pix</label>
      <input
        id="mark-date"
        type="date"
        data-mark-date
        [value]="paidOn()"
        [min]="min()"
        [max]="max()"
        (input)="onDate($event)"
        [attr.aria-invalid]="!!errors().paidOn"
        [attr.aria-describedby]="errors().paidOn ? 'mark-date-error' : null"
        class="w-full min-h-12 px-3 text-base border border-edge-field rounded-xl bg-surface text-fg
               focus:outline-none focus:ring-2 focus:ring-primary-400"
      />
      @if (errors().paidOn; as e) {
        <p id="mark-date-error" class="text-xs text-rose-700 dark:text-rose-300" data-mark-error="paidOn">{{ e }}</p>
      }
    </div>
  `,
})
export class PayoutMarkFields {
  readonly amount = model('');
  readonly paidOn = model('');
  readonly min = input.required<string>();
  readonly max = input.required<string>();
  readonly withAmount = input(true);
  readonly amountHint = input('O valor que saiu no Pix.');
  readonly errors = input<{ amount?: string; paidOn?: string }>({});

  protected onAmount(event: Event): void {
    this.amount.set(applyPtBrMoneyMask(event, this.amount()).value);
  }

  protected onDate(event: Event): void {
    this.paidOn.set((event.target as HTMLInputElement).value);
  }
}
