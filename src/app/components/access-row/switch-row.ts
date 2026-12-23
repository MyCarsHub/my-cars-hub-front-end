import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { Icon } from '../core/icon/icon';
import { InfoTip } from '../info-tip/info-tip';
import type { IconName } from '../core/icon/icon-set';

let nextId = 0;

/**
 * Uma linha de liga e desliga: a linha inteira é a chave (`role="switch"`), com o texto de apoio
 * ligado a ela. Verde quando ligada. Peça só do visual novo.
 */
@Component({
  selector: 'app-switch-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, InfoTip],
  host: { class: 'relative block' },
  template: `
    <button
      type="button"
      role="switch"
      class="flex min-h-14 w-full items-center gap-3 rounded-inner py-2 text-left
             disabled:cursor-not-allowed disabled:opacity-50
             focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
      [disabled]="disabled()"
      [attr.aria-checked]="checked()"
      [attr.aria-labelledby]="id"
      [attr.aria-describedby]="hint() ? id + '-hint' : null"
      (click)="checked.set(!checked())"
    >
      @if (icon(); as name) {
        <app-icon [name]="name" class="text-fg-muted" />
      }
      <span class="min-w-0 flex-1">
        <span class="block text-base text-fg" [id]="id">{{ label() }}</span>
        @if (hint()) {
          <span class="block text-sm text-fg-subtle" [id]="id + '-hint'">{{ hint() }}</span>
        }
      </span>
      @if (tip()) {
        <span class="size-11 shrink-0"></span>
      }
      <span
        class="flex h-8 w-13 shrink-0 items-center rounded-full p-0.5 ring-1 ring-inset transition-colors
               duration-change motion-reduce:transition-none"
        [class]="checked() ? 'bg-emerald-700 ring-transparent' : 'bg-fg/[0.12] ring-edge-field'"
        aria-hidden="true"
      >
        <span
          class="size-7 rounded-full bg-white shadow-card transition-transform duration-change ease-ios
                 motion-reduce:transition-none"
          [class.translate-x-5]="checked()"
        ></span>
      </span>
    </button>
    @if (tip(); as text) {
      <!-- Irmão do botão, no vão que ele deixa: um botão não pode ficar dentro do outro. -->
      <app-info-tip
        #info
        class="absolute! top-4.5 right-18.5"
        [label]="'Explicar ' + label()"
        [controls]="id + '-tip'"
      />
      <p class="pb-2 text-sm text-brand-blue-strong" [id]="id + '-tip'" [hidden]="!info.expanded()">
        {{ text }}
      </p>
    }
  `,
})
export class SwitchRow {
  readonly label = input.required<string>();
  readonly hint = input('');
  /** Explicação atrás de um "i", ao lado da chave. */
  readonly tip = input('');
  readonly icon = input<IconName | null>(null);
  readonly checked = model(false);
  readonly disabled = input(false);

  protected readonly id = `switch-row-${++nextId}`;
}
