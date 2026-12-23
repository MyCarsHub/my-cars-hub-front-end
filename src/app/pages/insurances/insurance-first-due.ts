import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { ReactiveFormsModule, type FormControl } from '@angular/forms';

import { FormDate } from '../../components/form-field/form-date';
import { UiNext } from '../../services/ui-next.service';

/** O 1º vencimento do prêmio parcelado: o campo de hoje e, no visual novo, a data dos formulários. */
@Component({
  selector: 'app-insurance-first-due',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormDate, ReactiveFormsModule],
  host: { class: 'block min-w-0' },
  template: `
    @if (next()) {
      <app-form-date [label]="label" [hint]="hint" [controlId]="id" [control]="control()" />
    } @else {
      <label [for]="id" class="block text-xs font-medium text-fg-soft mb-1">{{ label }}</label>
      <input
        [id]="id"
        type="date"
        [formControl]="control()"
        [attr.aria-describedby]="id + '-hint'"
        class="w-full bg-surface-muted border rounded-xl px-4 py-3 text-fg-body min-h-[48px]
               focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors"
      />
      <p [id]="id + '-hint'" class="text-xs text-fg-subtle mt-1">{{ hint }}</p>
    }
  `,
})
export class InsuranceFirstDue {
  readonly control = input.required<FormControl<string>>();

  protected readonly next = inject(UiNext).on;
  protected readonly id = 'insurance-installments-first-due';
  protected readonly label = 'Vencimento da 1ª parcela';
  protected readonly hint = 'Opcional. Em branco, o sistema decide a partir da vigência.';
}
