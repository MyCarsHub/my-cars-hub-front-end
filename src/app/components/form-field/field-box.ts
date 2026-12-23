import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

/**
 * A caixa em volta de UM controle nativo, para o que fica dentro dele sem ser digitado: "R$" antes,
 * "km" ou "%" depois, e a nossa seta no lugar da do navegador num `select`.
 *
 * ```html
 * <app-field-box prefix="R$"><input appFieldControl formControlName="price" /></app-field-box>
 * <app-field-box select><select appFieldControl formControlName="type">…</select></app-field-box>
 * ```
 *
 * Os textos são decorativos: o rótulo do campo é que diz a unidade a quem não vê a tela. Com a chave
 * desligada ela só escreve o prefixo e o sufixo como as telas fazem hoje; o respiro do controle
 * (`pl-10`) continua sendo o dele.
 */
@Component({
  selector: 'app-field-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative block min-w-0',
    '[class]': 'room()',
  },
  template: `
    <ng-content />
    @if (prefix(); as text) {
      <span
        class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-fg-faint
               next:left-4 next:text-base next:text-fg-subtle"
        aria-hidden="true"
        >{{ text }}</span
      >
    }
    @if (suffix(); as text) {
      <span
        class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-fg-faint
               next:right-4 next:text-base next:text-fg-subtle"
        aria-hidden="true"
        >{{ text }}</span
      >
    }
    @if (select()) {
      <svg
        class="pointer-events-none absolute inset-y-0 right-4 my-auto hidden size-5 text-fg-muted next:block"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    }
  `,
})
export class FieldBox {
  readonly prefix = input('');
  readonly suffix = input('');
  readonly select = input(false, { transform: booleanAttribute });

  /** O respiro do controle, por cima do que a tela escreveu nele. Por extenso: o Tailwind lê daqui. */
  protected readonly room = computed(() =>
    [
      this.prefix() && 'next:[&>input]:pl-11!',
      this.suffix() && 'next:[&>input]:pr-12!',
      this.select() && 'next:[&>select]:appearance-none next:[&>select]:bg-none! next:[&>select]:pr-11!',
    ]
      .filter(Boolean)
      .join(' '),
  );
}
