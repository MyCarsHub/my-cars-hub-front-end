import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * One answer of a closed question in the end-rental dialog (how the car stays, how the deposit
 * goes back): the whole row is the target, and the radio is the native one.
 */
@Component({
  selector: 'app-end-rental-option',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <label
      class="flex items-start gap-3 rounded-lg next:rounded-field border border-edge bg-surface next:bg-canvas px-3 py-2 next:px-4 next:py-3 cursor-pointer"
      [class.ring-2]="checked()"
      [class.ring-primary-400]="checked()"
      [class.border-primary-400]="checked()"
    >
      <input
        type="radio"
        [name]="name()"
        [value]="value()"
        [checked]="checked()"
        (change)="picked.emit()"
        [disabled]="disabled()"
        class="mt-1 next:size-4 next:shrink-0 accent-primary-500"
      />
      <span class="flex-1 min-w-0">
        <span class="block text-sm next:text-base font-medium text-fg-body">{{ label() }}</span>
        <span class="block text-xs next:text-sm text-fg-subtle next:text-fg-muted">{{ hint() }}</span>
      </span>
    </label>
  `,
})
export class EndRentalOption {
  readonly name = input.required<string>();
  readonly value = input.required<string>();
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly checked = input(false);
  readonly disabled = input(false);

  readonly picked = output<void>();
}
