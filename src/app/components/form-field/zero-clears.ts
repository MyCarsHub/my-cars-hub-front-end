import { Directive, ElementRef, inject } from '@angular/core';
import { NgControl } from '@angular/forms';

const ZERO = '0,00';

/**
 * Um valor que abre em "0,00" e que a pessoa troca, em vez de escrever depois do zero ("0,0080").
 *
 * Ao entrar, o zero sai só da vista: o controle continua valendo zero, então nada fica inválido
 * enquanto ninguém digita. Ao sair com o campo vazio, o "0,00" volta. Um valor de verdade não muda.
 */
@Directive({
  selector: 'input[appZeroClears]',
  host: { placeholder: ZERO, '(focus)': 'enter()', '(blur)': 'leave()' },
})
export class ZeroClears {
  private readonly input = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private readonly control = inject(NgControl, { self: true });

  protected enter(): void {
    if (this.input.value === ZERO) this.input.value = '';
  }

  protected leave(): void {
    if (!this.input.value.trim()) this.control.control?.setValue(ZERO);
  }
}
