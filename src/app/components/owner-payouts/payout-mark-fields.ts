import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

import { addDays, dayMonth } from '../../utils/payout-periods';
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
        <label for="mark-amount" class="text-sm font-medium text-fg-soft">Valor repassado <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span></label>
        <div class="relative">
          <span class="absolute inset-y-0 left-3 flex items-center text-base text-fg-subtle" aria-hidden="true">R$</span>
          <input
            id="mark-amount"
            data-mark-amount
            aria-required="true"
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
      <label for="mark-date" class="text-sm font-medium text-fg-soft">Dia do Pix <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span></label>
      @if (shortcuts().length > 0) {
        <div class="grid grid-cols-2 gap-2" role="group" aria-label="Atalhos do dia do Pix">
          @for (s of shortcuts(); track s.day) {
            <button
              type="button"
              [attr.data-mark-day]="s.day"
              [attr.aria-pressed]="s.day === paidOn()"
              (click)="paidOn.set(s.day)"
              class="press min-h-11 px-3 rounded-xl text-sm font-semibold tabular-nums transition-colors duration-150
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              [class]="s.day === paidOn() ? 'bg-fg text-surface' : 'bg-surface-sunken dark:bg-canvas text-fg-soft hover:text-fg'"
            >{{ s.label }}</button>
          }
        </div>
      }
      <input
        id="mark-date"
        type="date"
        data-mark-date
        aria-required="true"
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
  /** Hoje: o Pix não pode ser no futuro. */
  readonly max = input.required<string>();
  /** "Hoje" e "Ontem" com um toque, só os que o período aceita. */
  protected readonly shortcuts = computed(() => {
    const yesterday = addDays(this.max(), -1);
    return [
      { day: this.max(), label: `Hoje, ${dayMonth(this.max())}` },
      { day: yesterday, label: `Ontem, ${dayMonth(yesterday)}` },
    ].filter((s) => s.day >= this.min());
  });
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
