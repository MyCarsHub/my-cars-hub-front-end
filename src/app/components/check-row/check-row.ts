import { ChangeDetectionStrategy, Component, booleanAttribute, input, model } from '@angular/core';

import { Icon } from '../core/icon/icon';

let nextId = 0;

/**
 * Uma caixa de marcar com a frase ao lado ("Autorizo o tratamento dos dados… *"). A linha inteira é o
 * alvo, a caixa é um `checkbox` de verdade, e a frase é projetada, então pode ter link. Peça só do
 * visual novo.
 */
@Component({
  selector: 'app-check-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
    <label
      class="flex min-h-12 cursor-pointer items-start gap-3 py-2.5 has-disabled:cursor-not-allowed has-disabled:opacity-50"
    >
      <span class="relative grid size-6.5 shrink-0 place-items-center">
        <input
          type="checkbox"
          class="peer absolute inset-0 m-0 size-full cursor-[inherit] appearance-none rounded-lg border-2
                 border-edge-field transition-colors duration-change checked:border-transparent
                 checked:bg-emerald-700 dark:checked:bg-emerald-500 aria-invalid:border-rose-500 motion-reduce:transition-none
                 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
          [checked]="checked()"
          [disabled]="disabled()"
          [attr.aria-required]="required() ? 'true' : null"
          [attr.aria-invalid]="error() ? 'true' : null"
          [attr.aria-describedby]="error() ? id : null"
          (change)="checked.set(box.checked)"
          #box
        />
        <app-icon
          name="check"
          [size]="16"
          class="pointer-events-none relative text-white opacity-0 dark:text-black peer-checked:opacity-100"
        />
      </span>
      <span class="min-w-0 flex-1 text-base text-fg-soft">
        <ng-content />
        @if (required()) {
          <span class="ml-1 text-primary-700 dark:text-primary-400" aria-hidden="true">*</span>
        }
      </span>
    </label>
    @if (error(); as message) {
      <p class="text-sm text-danger-note" role="alert" [id]="id">{{ message }}</p>
    }
  `,
})
export class CheckRow {
  readonly checked = model(false);
  readonly required = input(false, { transform: booleanAttribute });
  /** While the answer is being sent: the box keeps what was said and does not change. */
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly error = input<string | null>(null);

  protected readonly id = `check-row-${++nextId}-err`;
}
