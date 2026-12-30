import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Icon } from '../../core/icon/icon';

export interface PillOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
}

/** The room of a pill in the top row: it shares the phone's width, and has its own from `md`. */
export const PILL =
  'relative min-w-0 basis-0 overflow-hidden rounded-full md:grow-0 md:visible ' +
  'transition-[flex-grow] duration-enter ease-ios motion-reduce:transition-none';
export const PILL_ARROW =
  'pointer-events-none absolute inset-y-0 right-3 sm:right-4 items-center text-fg-muted';

/**
 * One filter in sight in the top row of a list ("Pessoa: todas"), beside `app-list-search-field`.
 * The row gives it its room: `[class]="PILL + ' md:basis-52 grow'"`.
 */
@Component({
  selector: 'app-list-pill-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
    <!-- The select covers the pill: its text stays at 16px (iOS zooms below it), what is read fits. -->
    <select
      #field
      [attr.aria-label]="label()"
      class="peer absolute inset-0 z-10 size-full cursor-pointer appearance-none text-base opacity-0"
      (change)="pick(field.value)"
    >
      <option value="" [selected]="!value()">{{ everything() }}</option>
      @for (option of options(); track option.value) {
        <option [value]="option.value" [selected]="option.value === value()">
          {{ option.label }}
        </option>
      }
    </select>
    <span
      aria-hidden="true"
      data-pill-text
      class="flex min-h-12 items-center rounded-full bg-surface pr-8 pl-4 text-sm font-semibold
             text-fg peer-focus-visible:ring-2 peer-focus-visible:ring-primary-400
             peer-focus-visible:ring-inset sm:pr-10 sm:pl-5 sm:text-base"
    >
      <span class="truncate">{{ text() }}</span>
    </span>
    <app-icon name="chevron-down" [size]="16" [class]="arrow" />
  `,
})
export class ListPillSelect<T extends string = string> {
  /** The spoken name of the field ("Pessoa"). */
  readonly label = input.required<string>();
  /** What it says with nothing chosen ("Pessoa: todas"). */
  readonly everything = input.required<string>();
  readonly options = input.required<readonly PillOption<T>[]>();
  readonly value = input<T | ''>('');
  /** `''` = everything. */
  readonly picked = output<T | ''>();

  protected readonly arrow = PILL_ARROW;
  protected readonly text = computed(
    () =>
      this.options().find((option) => option.value === this.value())?.label ?? this.everything(),
  );

  protected pick(value: string): void {
    this.picked.emit(this.options().find((option) => option.value === value)?.value ?? '');
  }
}
