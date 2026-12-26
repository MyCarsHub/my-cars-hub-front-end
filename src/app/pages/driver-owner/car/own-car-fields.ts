import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { switchMap } from 'rxjs';

import { DateField } from '../../../components/core/date-field/date-field';
import { FieldBox } from '../../../components/form-field/field-box';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import { serverErrorOf } from '../../../services/api-error';
import { applyPtBrMoneyMaskToControl } from '../../../utils/ptbr-money-mask';
import { maskKm } from '../../rentals/rental-create/cards/terms-rules';
import type { CarField, OwnCarForm, OwnCarKey } from './own-car-form';
import { plateText } from './own-car.model';

const CONTROL =
  'w-full min-h-12 rounded-field border bg-[var(--field-fill,var(--color-surface))] px-4 text-base text-fg ' +
  'placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-primary-400';

/** The fields of the own car, two by two. The same ones in the sign-up and in the edit of "Meu carro". */
@Component({
  selector: 'app-own-car-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DateField, FieldBox, FieldControl, FormField, ReactiveFormsModule],
  host: { class: 'grid grid-cols-2 items-start gap-x-4 gap-y-5' },
  template: `
    @for (f of fields(); track f.key) {
      <div [formGroup]="form()" [class]="f.wide ? 'col-span-2 min-w-0' : 'min-w-0'">
        @if (f.kind === 'date') {
          <app-date-field
            [label]="f.label"
            [required]="!!f.required"
            [message]="dateError(f.key)"
            [controlId]="'own-car-' + f.key"
            [value]="value()[f.key]"
            (valueChange)="setDate(f.key, $event)"
          />
        } @else {
          <app-form-field
            [label]="f.label"
            [controlId]="'own-car-' + f.key"
            [required]="!!f.required"
            [hint]="f.hint ?? ''"
            [control]="form().controls[f.key]"
            [messages]="f.messages ?? {}"
            [error]="f.key === 'yearModel' ? yearError() : null"
          >
            @switch (f.kind) {
              @case ('select') {
                <app-field-box select>
                  <select appFieldControl [formControlName]="f.key" [class]="control">
                    @if (!f.required) {
                      <option value="">Não sei</option>
                    }
                    @for (option of f.options; track option.value) {
                      <option [value]="option.value">{{ option.label }}</option>
                    }
                  </select>
                </app-field-box>
              }
              @case ('km') {
                <app-field-box suffix="km">
                  <input
                    appFieldControl
                    autocomplete="off"
                    inputmode="numeric"
                    [formControlName]="f.key"
                    [placeholder]="f.placeholder ?? ''"
                    [class]="control"
                    (input)="typed($event, f)"
                  />
                </app-field-box>
              }
              @case ('money') {
                <app-field-box prefix="R$">
                  <input
                    appFieldControl
                    autocomplete="off"
                    inputmode="decimal"
                    [formControlName]="f.key"
                    [placeholder]="f.placeholder ?? ''"
                    [class]="control + ' pl-10'"
                    (input)="typed($event, f)"
                  />
                </app-field-box>
              }
              @default {
                <input
                  appFieldControl
                  autocomplete="off"
                  spellcheck="false"
                  [attr.inputmode]="f.kind === 'digits' ? 'numeric' : null"
                  [attr.autocapitalize]="f.kind === 'plate' || f.kind === 'code' ? 'characters' : 'words'"
                  [attr.maxlength]="f.kind === 'plate' ? 10 : (f.max ?? null)"
                  [formControlName]="f.key"
                  [placeholder]="f.placeholder ?? ''"
                  [class]="control"
                  (input)="typed($event, f)"
                />
              }
            }
          </app-form-field>
        }
      </div>
    }
  `,
})
export class OwnCarFields {
  readonly form = input.required<OwnCarForm>();
  readonly fields = input.required<readonly CarField[]>();

  protected readonly control = CONTROL;

  private readonly event = toSignal(toObservable(this.form).pipe(switchMap((form) => form.events)));
  protected readonly value = computed(() => {
    this.event();
    return this.form().getRawValue();
  });
  /** The rule is of the pair, so the error of the group is shown on the model year. */
  protected readonly yearError = computed(() => {
    this.event();
    const { yearModel } = this.form().controls;
    if (!this.form().hasError('yearModelRange') || !yearModel.touched) return null;
    const made = Number(this.value().yearManufacture);
    return `Para um carro de ${made}, o modelo é ${made} ou ${made + 1}.`;
  });

  /** His dates are optional: only the server complains about one. */
  protected dateError(key: OwnCarKey): string | null {
    this.event();
    return serverErrorOf(this.form().get(key));
  }

  protected setDate(key: OwnCarKey, value: string): void {
    this.form().get(key)?.setValue(value);
  }

  protected typed(event: Event, field: CarField): void {
    const box = event.target as HTMLInputElement;
    const control = this.form().get(field.key);
    if (!control || field.kind === 'text') return;
    if (field.kind === 'money') return applyPtBrMoneyMaskToControl(event, control);
    if (field.kind === 'km') {
      const { value, caret } = maskKm(box.value, box.selectionStart ?? box.value.length);
      control.setValue(value);
      box.value = value;
      box.setSelectionRange(caret, caret);
      return;
    }
    const raw = box.value;
    const clean =
      field.kind === 'plate'
        ? plateText(raw)
        : field.kind === 'digits'
          ? raw.replace(/\D/g, '')
          : raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (clean !== raw) box.value = clean;
    control.setValue(clean);
  }
}
