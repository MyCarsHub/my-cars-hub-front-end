import { ChangeDetectionStrategy, Component, input, linkedSignal, output } from '@angular/core';

import { ReasonPicker } from '../../components/core/reason-picker/reason-picker';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import type { RentalInvoiceReason } from '../../types/rental-invoice.types';
import { NOT_NEEDED_REASONS } from '../../utils/rental-invoices-view';

export interface SkipValue {
  readonly reasonCode: RentalInvoiceReason;
  readonly reasonText: string | null;
}

/** Por que a cobrança não precisa de nota. */
@Component({
  selector: 'app-invoice-skip-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FieldControl, FormField, ReasonPicker],
  host: { class: 'grid gap-4' },
  template: `
    <app-reason-picker
      legend="Motivo"
      [options]="reasons"
      [showNote]="false"
      [columns]="1"
      [reason]="reason()"
      (reasonChange)="pick($event)"
    />
    @if (reasonError(); as message) {
      <p role="alert" class="text-sm text-rose-600 dark:text-rose-300">{{ message }}</p>
    }
    @if (reason() === 'OTHER') {
      <app-form-field label="Qual motivo?" [error]="textError()">
        <input
          appFieldControl
          #other
          type="text"
          maxlength="200"
          autocomplete="off"
          placeholder="Escreva em poucas palavras"
          data-testid="invoice-reason-text"
          [value]="text()"
          (input)="write(other.value)"
          class="min-h-12 w-full rounded-field border bg-surface px-4 text-base text-fg
                 placeholder:text-fg-subtle focus:outline-none focus:ring-2 focus:ring-primary-400"
        />
      </app-form-field>
    }
  `,
})
export class InvoiceSkipForm {
  /** O motivo que os dados da cobrança já indicam (carro de terceiro, pagamento devolvido). */
  readonly suggested = input<RentalInvoiceReason | null>(null);
  readonly serverErrors = input<Readonly<Record<string, string>>>({});
  readonly saved = output<SkipValue>();

  protected readonly reasons = NOT_NEEDED_REASONS;
  protected readonly reason = linkedSignal<string | null>(() => this.suggested());
  protected readonly text = linkedSignal({ source: this.suggested, computation: () => '' });
  protected readonly reasonError = linkedSignal<string | null>(
    () => this.serverErrors()['reasonCode'] ?? null,
  );
  protected readonly textError = linkedSignal<string | null>(
    () => this.serverErrors()['reasonText'] ?? null,
  );

  protected pick(reason: string | null): void {
    this.reason.set(reason);
    this.reasonError.set(null);
    this.textError.set(null);
  }

  protected write(text: string): void {
    this.text.set(text);
    this.textError.set(null);
  }

  submit(): void {
    const code = NOT_NEEDED_REASONS.find((r) => r.value === this.reason())?.value;
    if (!code) {
      this.reasonError.set('Escolha o motivo.');
      return;
    }
    const text = this.text().trim();
    if (code === 'OTHER' && !text) {
      this.textError.set('Escreva o motivo.');
      return;
    }
    this.saved.emit({ reasonCode: code, reasonText: code === 'OTHER' ? text : null });
  }
}
