import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';

import { DateField } from '../../components/core/date-field/date-field';
import { FieldControl, FormField } from '../../components/form-field/form-field';
import { todayInBusinessTz } from '../../utils/business-clock';
import { issuedOnProblem, numberProblem } from '../../utils/rental-invoices-view';

export interface MarkValue {
  readonly noteNumber: string;
  readonly issuedOn: string;
}

/** Número e data da nota, para marcar ou corrigir. Quem usa salva e devolve os erros do servidor. */
@Component({
  selector: 'app-invoice-mark-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DateField, FieldControl, FormField],
  template: `
    <form class="grid gap-4" novalidate (submit)="submit($event)">
      <app-form-field label="Número da nota" [error]="numberError()">
        <input
          appFieldControl
          #number
          type="text"
          inputmode="numeric"
          autocomplete="off"
          maxlength="20"
          placeholder="Ex.: 17"
          data-autofocus
          data-testid="invoice-number"
          [value]="noteNumber()"
          (input)="onNumber(number.value)"
          class="min-h-12 w-full rounded-field border bg-surface px-4 text-base text-fg
                 tabular-nums placeholder:text-fg-subtle focus:outline-none focus:ring-2 focus:ring-primary-400"
        />
      </app-form-field>
      <app-date-field
        label="Data de emissão"
        testId="invoice-date"
        [required]="false"
        [max]="today"
        [value]="issuedOn()"
        (valueChange)="onDate($event)"
        [message]="dateError()"
      />
    </form>
  `,
})
export class InvoiceMarkForm {
  /** O que já está anotado (corrigir); sem isto, a data nasce hoje. */
  readonly initial = input<MarkValue | null>(null);
  readonly serverErrors = input<Readonly<Record<string, string>>>({});
  readonly saved = output<MarkValue>();

  protected readonly today = todayInBusinessTz();
  protected readonly noteNumber = linkedSignal(() => this.initial()?.noteNumber ?? '');
  protected readonly issuedOn = linkedSignal(() => this.initial()?.issuedOn ?? this.today);
  protected readonly numberError = linkedSignal<string | null>(
    () => this.serverErrors()['noteNumber'] ?? null,
  );
  protected readonly dateError = linkedSignal<string | null>(
    () => this.serverErrors()['issuedOn'] ?? null,
  );
  private readonly touched = signal(false);

  protected onNumber(value: string): void {
    this.noteNumber.set(value);
    this.numberError.set(this.touched() ? numberProblem(value) : null);
  }

  protected onDate(value: string): void {
    this.issuedOn.set(value);
    this.dateError.set(this.touched() ? issuedOnProblem(value, this.today) : null);
  }

  submit(event?: Event): void {
    event?.preventDefault();
    this.touched.set(true);
    const noteNumber = this.noteNumber().trim();
    const issuedOn = this.issuedOn();
    this.numberError.set(numberProblem(noteNumber));
    this.dateError.set(issuedOnProblem(issuedOn, this.today));
    if (!this.numberError() && !this.dateError()) this.saved.emit({ noteNumber, issuedOn });
  }
}
