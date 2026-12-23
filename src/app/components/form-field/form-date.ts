import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, ReactiveFormsModule, type FormControl } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';

import { UiNext } from '../../services/ui-next.service';
import { resolveValidationMessage } from '../../services/validation-messages';
import { DateField } from '../core/date-field/date-field';
import { FieldControl, FormField } from './form-field';

/**
 * A data de um formulário reativo: o campo do navegador de hoje e, no visual novo, o
 * `app-date-field` (digitada no computador, calendário no celular). Ele não conhece `FormControl`;
 * aqui fica só a ligação do valor, do "visitado", da mensagem de erro e do travado, uma vez para as
 * datas dos formulários (veículo, seguro, financiamento, manutenção e multa).
 *
 * `controlId` é o id do campo e o `data-testid` dele no visual novo.
 */
@Component({
  selector: 'app-form-date',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DateField, FieldControl, FormField, ReactiveFormsModule],
  // `ng-invalid` como num controle ligado: é por ela que o formulário acha o primeiro campo errado.
  host: {
    // O fundo dos outros campos de formulário (`bg-surface-muted`).
    class: 'block min-w-0 next:[--field-fill:var(--color-surface-muted)]',
    '[class.ng-invalid]': 'state().invalid',
  },
  template: `
    @if (next()) {
      <app-date-field
        [label]="label()"
        [hint]="hint()"
        [controlId]="controlId()"
        [testId]="controlId()"
        [required]="required()"
        [disabled]="state().disabled"
        [message]="state().error"
        [max]="max()"
        [value]="state().value"
        (valueChange)="pick($event)"
        (left)="date().markAsTouched()"
      />
    } @else {
      <app-form-field
        [label]="label()"
        [hint]="hint()"
        [controlId]="controlId()"
        [required]="required()"
        [control]="control()"
        [messages]="messages()"
      >
        <input appFieldControl type="date" [attr.max]="max()" [formControl]="date()" [class]="inputClass()" />
      </app-form-field>
    }
  `,
})
export class FormDate {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly controlId = input.required<string>();
  readonly control = input.required<AbstractControl | null>();
  readonly required = input(false);
  /** O último dia que dá para escolher, `yyyy-MM-dd`. */
  readonly max = input<string | null>(null);
  readonly messages = input<Readonly<Record<string, string>>>({});
  /** O respiro lateral do campo de hoje, que muda de tela para tela. */
  readonly narrow = input(false);

  protected readonly next = inject(UiNext).on;
  protected readonly date = computed(() => this.control() as FormControl<string>);

  protected readonly state = toSignal(
    toObservable(this.date).pipe(
      switchMap((date) =>
        date.events.pipe(
          startWith(null),
          map(() => ({
            value: date.value ?? '',
            disabled: date.disabled,
            invalid: date.invalid,
            error:
              date.touched || date.dirty
                ? resolveValidationMessage(date.errors, this.messages())
                : null,
          })),
        ),
      ),
    ),
    { initialValue: { value: '', disabled: false, invalid: false, error: null as string | null } },
  );

  protected readonly inputClass = computed(
    () =>
      `w-full bg-surface-muted border rounded-xl py-3 text-fg-body ${this.narrow() ? 'px-3' : 'px-4'} ` +
      'focus:ring-2 focus:ring-primary-600 focus:border-primary-600 transition-colors',
  );

  protected pick(value: string): void {
    this.date().setValue(value);
    this.date().markAsDirty();
  }
}
