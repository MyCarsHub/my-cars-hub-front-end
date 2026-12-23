import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { OptionGroup } from '../../../../components/option-group/option-group';
import { UiNext } from '../../../../services/ui-next.service';

export interface EndRentalChoice<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint: string;
}

/**
 * A closed question of the end-rental dialog (how the car stays, how the deposit goes back). The new
 * look is the shared `app-option-group`; the other branch is today's rows and leaves with the key.
 */
@Component({
  selector: 'app-end-rental-choices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OptionGroup],
  host: {
    class: 'block',
    '[attr.role]': "next() && describedBy() ? 'group' : null",
    '[attr.aria-describedby]': 'next() ? describedBy() : null',
  },
  template: `
    @if (next()) {
      <app-option-group
        [label]="quiet() ? '' : label()"
        [ariaLabel]="quiet() ? label() : null"
        [columns]="1"
        [testId]="name()"
        [options]="cards()"
        [value]="[value()]"
        (valueChange)="pick($event[0])"
      />
    } @else {
      <fieldset class="space-y-2" [attr.aria-describedby]="describedBy()">
        <legend [class]="quiet() ? 'sr-only' : 'block text-sm font-medium text-fg-soft mb-1.5'">{{ label() }}</legend>
        @for (o of options(); track o.value) {
          <label
            class="flex items-start gap-3 rounded-lg border border-edge bg-surface px-3 py-2 cursor-pointer"
            [class.ring-2]="value() === o.value"
            [class.ring-primary-400]="value() === o.value"
            [class.border-primary-400]="value() === o.value"
          >
            <input
              type="radio"
              [name]="name()"
              [value]="o.value"
              [checked]="value() === o.value"
              (change)="pick(o.value)"
              [disabled]="disabled()"
              class="mt-1 accent-primary-500"
            />
            <span class="flex-1 min-w-0">
              <span class="block text-sm font-medium text-fg-body">{{ o.label }}</span>
              <span class="block text-xs text-fg-subtle">{{ o.hint }}</span>
            </span>
          </label>
        }
      </fieldset>
    }
  `,
})
export class EndRentalChoices<T extends string> {
  protected readonly next = inject(UiNext).on;

  readonly name = input.required<string>();
  readonly label = input.required<string>();
  /** The title is already on the screen: only a screen reader gets this one. */
  readonly quiet = input(false);
  readonly options = input.required<readonly EndRentalChoice<T>[]>();
  readonly value = input.required<T>();
  readonly disabled = input(false);
  readonly describedBy = input<string | null>(null);

  readonly picked = output<T>();

  protected readonly cards = computed(() =>
    this.options().map((o) => ({ ...o, disabled: this.disabled() })),
  );

  protected pick(value: string): void {
    const choice = this.options().find((o) => o.value === value);
    if (choice) this.picked.emit(choice.value);
  }
}
