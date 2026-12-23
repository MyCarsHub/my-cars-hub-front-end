import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

import { formatBRL } from '../../types/dashboard.types';
import { applyPtBrMoneyMask } from '../../utils/ptbr-money-mask';
import { parsePtBrMoneyCents } from '../../utils/ptbr-number';
import { Icon } from '../core/icon/icon';
import { CHOICE_FILL } from '../core/selection-marker/selection-marker';

let nextId = 0;

/**
 * O valor grande das folhas de repasse no visual novo. O texto é o do campo ("1.755,00"). Com
 * `totalCents` a caixa diz se o valor é igual ao total do período ou quanto falta ou sobra: só
 * informa, quem confere é o back.
 */
@Component({
  selector: 'app-amount-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
    <div [class]="box" [class.ring-rose-500]="error()">
      <label [for]="id" class="block text-sm text-fg-muted">
        {{ label() }}
        <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span>
      </label>
      <div class="flex items-center gap-2 text-figure text-fg">
        <span aria-hidden="true">R$</span>
        <input
          class="min-h-12 w-full min-w-0 bg-transparent text-figure tabular-nums placeholder:text-fg-faint focus:outline-none"
          inputmode="decimal"
          autocomplete="off"
          placeholder="0,00"
          aria-required="true"
          data-amount-box
          [id]="id"
          [value]="amount()"
          [attr.aria-invalid]="error() ? 'true' : null"
          [attr.aria-describedby]="error() || compare() ? id + '-note' : null"
          (input)="onInput($event)"
        />
      </div>
      @if (error(); as message) {
        <p class="text-sm text-danger-note" role="alert" [id]="id + '-note'">{{ message }}</p>
      } @else if (compare(); as c) {
        <p
          class="flex items-start gap-1.5 text-sm"
          [class]="c.same ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'"
          aria-live="polite"
          data-amount-compare
          [id]="id + '-note'"
        >
          <app-icon class="flex-none" [name]="c.same ? 'check' : 'alert'" [size]="20" />
          <span class="tabular-nums">{{ c.text }}</span>
        </p>
      }
    </div>
  `,
})
export class AmountBox {
  readonly label = input('Valor repassado');
  readonly amount = model('');
  /** O total do período, do back; nulo não compara. */
  readonly totalCents = input<number | null>(null);
  readonly error = input<string | null>(null);

  protected readonly id = `amount-box-${++nextId}`;
  protected readonly box =
    `rounded-inner px-4 pt-3 pb-2.5 ring-inset transition-shadow duration-change ${CHOICE_FILL} ` +
    'focus-within:ring-2 focus-within:ring-primary-400 [&.ring-rose-500]:ring-1';

  protected readonly compare = computed(() => {
    const total = this.totalCents();
    const typed = parsePtBrMoneyCents(this.amount()).scaled;
    if (total === null || typed === null) return null;
    if (typed === total) return { same: true, text: 'Igual ao total do período' };
    const gap = formatBRL(Math.abs(typed - total));
    return { same: false, text: `${gap} a ${typed < total ? 'menos' : 'mais'} que o total do período` };
  });

  protected onInput(event: Event): void {
    this.amount.set(applyPtBrMoneyMask(event, this.amount()).value);
  }
}
