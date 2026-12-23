import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, ReactiveFormsModule, type FormControl } from '@angular/forms';
import { map, startWith, switchMap } from 'rxjs';

import { UiNext } from '../../services/ui-next.service';
import { resolveValidationMessage } from '../../services/validation-messages';
import { CalendarField } from '../calendar-field/calendar-field';
import { FieldControl, FormField } from './form-field';

/**
 * A data de um formulário reativo: o campo do navegador de hoje e, no visual novo, o
 * `app-calendar-field`. O calendário sozinho não conhece `FormControl`; aqui ficam a ligação do
 * valor, do "visitado", da mensagem de erro e do travado, uma vez para as cinco datas do veículo
 * (licenciamento, compra, contrato e a vigência do seguro).
 *
 * `controlId` é o id do campo e, no calendário, o `data-testid` do botão.
 */
@Component({
  selector: 'app-form-date',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CalendarField, FieldControl, FormField, ReactiveFormsModule],
  // `ng-invalid` como num controle ligado: é por ela que o formulário acha o primeiro campo errado.
  host: { class: 'block min-w-0', '[class.ng-invalid]': 'state().invalid' },
  template: `
    @if (next()) {
      <app-calendar-field
        [label]="label()"
        [required]="required()"
        [clearable]="!required()"
        [disabled]="state().disabled"
        [error]="state().error"
        [testId]="controlId()"
        [value]="state().value"
        (valueChange)="pick($event)"
        (closed)="date().markAsTouched()"
      />
    } @else {
      <app-form-field
        [label]="label()"
        [controlId]="controlId()"
        [required]="required()"
        [control]="control()"
        [messages]="messages()"
      >
        <input appFieldControl type="date" [formControl]="date()" [class]="inputClass()" />
      </app-form-field>
    }
  `,
})
export class FormDate {
  readonly label = input.required<string>();
  readonly controlId = input.required<string>();
  readonly control = input.required<AbstractControl | null>();
  readonly required = input(false);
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
            error: date.touched ? resolveValidationMessage(date.errors, this.messages()) : null,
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
