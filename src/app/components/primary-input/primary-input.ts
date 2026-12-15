import { NgOptimizedImage } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR, ReactiveFormsModule } from '@angular/forms';
import { FormField } from '../form-field/form-field';

type InputType = 'text' | 'email' | 'password' | 'number' | 'tel';
type InputMode = 'text' | 'numeric' | 'decimal' | 'tel' | 'email' | 'search' | 'url' | 'none';

let nextPrimaryInputId = 0;

/**
 * Rótulo + campo de texto com ControlValueAccessor.
 *
 * Acessibilidade: o `<label for>` aponta para o `id` do `<input>`. Dentro de um
 * `<app-form-field>`, o id, o `aria-invalid` e o `aria-describedby` (erro ou dica) vêm do
 * campo pai, como no `appFieldControl`. Fora dele, `invalid` e `describedBy` dizem o mesmo
 * para o erro que a tela desenha ao lado.
 */
@Component({
  selector: 'app-primary-input',
  imports: [ReactiveFormsModule, NgOptimizedImage],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => PrimaryInput),
      multi: true,
    },
  ],
  templateUrl: './primary-input.html',
  styleUrl: './primary-input.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrimaryInput implements ControlValueAccessor {
  label = input<string>('');
  type = input<InputType>('text');
  placeholder = input<string>('');
  iconSrc = input<string>('');
  maxLength = input<number | null>(null);
  required = input<boolean>(false);
  /** DOM id do campo. Sem ele: o do `app-form-field` pai, ou um gerado. */
  inputId = input<string>('');
  /** `autocomplete` do campo (ex.: `off` para dado de terceiro, `postal-code`). */
  autocomplete = input<string | null>(null);
  /** Teclado do celular (`numeric`, `email`…). */
  inputMode = input<InputMode | null>(null);
  /** `autocapitalize` (ex.: `characters` na placa). */
  autocapitalize = input<string | null>(null);
  /** Erro desenhado pela tela fora de um `app-form-field`. */
  invalid = input<boolean>(false);
  /** Id(s) do erro ou da dica desenhados pela tela fora de um `app-form-field`. */
  describedBy = input<string | null>(null);

  private readonly field = inject(FormField, { optional: true });
  private readonly autoId = `primary-input-${++nextPrimaryInputId}`;

  protected readonly id = computed(() => this.inputId() || this.field?.fieldId() || this.autoId);
  protected readonly ariaInvalid = computed(() =>
    this.invalid() || this.field?.invalid() ? 'true' : null,
  );
  protected readonly ariaDescribedBy = computed(() => {
    const ids = [this.field?.describedBy() ?? null, this.describedBy()].filter(
      (part): part is string => !!part && part.trim() !== '',
    );
    return ids.length > 0 ? ids.join(' ') : null;
  });

  protected readonly internalValue = signal<string>('');
  protected readonly isDisabled = signal<boolean>(false);

  private onChange: (value: string) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  onInput(event: Event) {
    const value = (event.target as HTMLInputElement).value;
    this.internalValue.set(value);
    this.onChange(value);
  }

  writeValue(value: unknown): void {
    this.internalValue.set(value === null || value === undefined ? '' : String(value));
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled.set(isDisabled);
  }
}
