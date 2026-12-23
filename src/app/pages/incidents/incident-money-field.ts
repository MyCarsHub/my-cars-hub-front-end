import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, model, output } from '@angular/core';

import { FieldBox } from '../../components/form-field/field-box';
import { formatPtBrMoney, parsePtBrMoneyCents } from '../../utils/ptbr-number';

/** Centavos do texto; `null` para vazio ou para o que não é um valor. */
function centsOf(text: string): number | null {
  return text.trim() ? parsePtBrMoneyCents(text).scaled : null;
}

/**
 * Um valor do sinistro no visual novo: "R$" na frente e a escrita brasileira ("4.100,50"). Quem usa
 * recebe reais, como no campo numérico de hoje; o que não é um valor avisa aqui e vale `null`.
 */
@Component({
  selector: 'app-incident-money-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldBox],
  host: { class: 'block min-w-0', '[class.ng-invalid]': 'invalid()' },
  template: `
    <label class="mb-1.5 block text-sm font-medium text-fg-soft" [attr.for]="controlId()">
      {{ label() }}
      @if (required()) { <span class="text-primary-700 dark:text-primary-400" aria-hidden="true">*</span> }
    </label>
    <app-field-box prefix="R$">
      <input
        type="text"
        inputmode="decimal"
        autocomplete="off"
        placeholder="0,00"
        [id]="controlId()"
        [value]="text()"
        [attr.aria-required]="required() ? 'true' : null"
        [attr.aria-invalid]="invalid() ? 'true' : null"
        [attr.aria-describedby]="controlId() + '-hint'"
        (input)="type($event)"
        class="min-h-12 w-full rounded-field border bg-surface-muted px-4 py-3 text-base text-fg-body tabular-nums transition-colors
               focus:border-primary-600 focus:ring-2 focus:ring-primary-600"
        [class]="invalid() ? 'border-rose-500' : 'border-edge-field'"
      />
    </app-field-box>
    <p class="mt-1.5 text-sm text-pretty" [id]="controlId() + '-hint'" [class]="invalid() ? 'text-danger-note' : 'text-fg-muted'"
      [attr.role]="invalid() ? 'alert' : null">{{ invalid() ? 'Escreva o valor assim: 1.500,50' : hint() }}</p>
  `,
})
export class IncidentMoneyField {
  readonly label = input.required<string>();
  readonly controlId = input.required<string>();
  readonly hint = input('');
  readonly required = input(false);
  /** Em reais, como nos campos numéricos de hoje. */
  readonly value = model<number | null>(null);
  /** O texto deixou de ser um valor, ou voltou a ser. */
  readonly refused = output<boolean>();

  /** O texto é de quem digita; só muda sozinho quando o valor muda por fora. */
  protected readonly text = linkedSignal<number | null, string>({
    source: this.value,
    computation: (reais, before) => {
      const cents = reais == null ? null : Math.round(reais * 100);
      if (before && centsOf(before.value) === cents) return before.value;
      return cents == null ? '' : formatPtBrMoney(cents);
    },
  });
  protected readonly invalid = computed(() => this.text().trim() !== '' && centsOf(this.text()) === null);

  protected type(event: Event): void {
    this.text.set((event.target as HTMLInputElement).value);
    const cents = centsOf(this.text());
    this.value.set(cents == null ? null : cents / 100);
    this.refused.emit(this.invalid());
  }
}
