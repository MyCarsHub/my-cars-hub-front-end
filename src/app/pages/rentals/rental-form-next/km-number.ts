import { Directive, ElementRef, Renderer2, forwardRef, inject } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

import { maskKm } from '../rental-create/cards/terms-rules';
import { intOf } from '../rental-wizard/wizard-format';

/**
 * Os km com ponto de milhar no campo ("61.300") e o NÚMERO de sempre no controle (61300; `null`
 * vazio): o corpo do pedido não muda.
 */
@Directive({
  selector: 'input[appKmNumber]',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => KmNumber), multi: true }],
  host: {
    inputmode: 'numeric',
    autocomplete: 'off',
    '(input)': 'typed()',
    '(blur)': 'touched()',
  },
})
export class KmNumber implements ControlValueAccessor {
  private readonly input = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private readonly renderer = inject(Renderer2);

  private changed: (value: number | null) => void = () => undefined;
  protected touched: () => void = () => undefined;

  protected typed(): void {
    const { value, caret } = maskKm(this.input.value, this.input.selectionStart ?? this.input.value.length);
    this.input.value = value;
    this.input.setSelectionRange(caret, caret);
    this.changed(intOf(value));
  }

  writeValue(value: number | null): void {
    this.renderer.setProperty(this.input, 'value', value == null ? '' : value.toLocaleString('pt-BR'));
  }
  registerOnChange(fn: (value: number | null) => void): void {
    this.changed = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.touched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.renderer.setProperty(this.input, 'disabled', disabled);
  }
}
