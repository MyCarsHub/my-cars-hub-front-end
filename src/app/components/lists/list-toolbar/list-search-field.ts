import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import { Icon } from '../../core/icon/icon';

/**
 * The search pill of the new look, inside the toolbar's top row.
 *
 * `shares` = a period control sits in the same row. On the phone there is no room for both, so the
 * search rests as a 48px circle and takes the row while it is focused or holds text; the toolbar
 * reads `open()` to give it the place of the period. From `md` up both fit and nothing collapses.
 */
@Component({
  selector: 'app-list-search-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { '[class]': 'hostClass()' },
  template: `
    <label [for]="fieldId()" class="sr-only">{{ label() }}</label>
    <app-icon
      name="search"
      class="pointer-events-none absolute inset-y-0 left-3.5 items-center text-fg-muted"
    />
    <input
      #field
      data-list-search
      [id]="fieldId()"
      type="search"
      inputmode="search"
      enterkeyhint="search"
      autocomplete="off"
      [placeholder]="placeholder()"
      [value]="value()"
      (input)="typed.emit(field.value)"
      (focus)="focused.set(true)"
      (blur)="focused.set(false)"
      [class]="inputClass()"
    />
    @if (value()) {
      <button
        type="button"
        data-list-search-clear
        aria-label="Limpar busca"
        (click)="typed.emit(''); field.focus()"
        class="absolute inset-y-0 right-0.5 my-auto grid size-11 place-items-center rounded-full
               text-fg-muted hover:text-fg cursor-pointer focus:outline-none focus-visible:ring-2
               focus-visible:ring-inset focus-visible:ring-primary-400"
      >
        <app-icon name="close" [size]="16" />
      </button>
    }
  `,
})
export class ListSearchField {
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly value = input('');
  readonly shares = input(false);

  readonly typed = output<string>();

  protected readonly focused = signal(false);
  /** Taking its full width on the phone. Always true when the row is not shared. */
  readonly open = computed(() => !this.shares() || this.focused() || this.value() !== '');

  protected readonly hostClass = computed(
    () =>
      'relative block min-w-0 basis-12 md:grow md:max-w-110 transition-[flex-grow] duration-enter ' +
      `ease-ios motion-reduce:transition-none ${this.open() ? 'grow' : 'grow-0'}`,
  );

  /** Resting as a circle there is no room for text: the icon is the whole field. */
  protected readonly inputClass = computed(() => {
    const right = this.open() ? (this.value() ? 'pr-12' : 'pr-4') : 'pr-0 md:pr-4';
    const hint = this.open()
      ? 'placeholder:text-fg-subtle'
      : 'placeholder:text-transparent md:placeholder:text-fg-subtle';
    return (
      `w-full min-h-12 pl-11 ${right} rounded-full bg-surface text-base text-fg ${hint} ` +
      'focus:outline-none focus:ring-2 focus:ring-inset ' +
      'focus:ring-primary-400 [&::-webkit-search-cancel-button]:hidden'
    );
  });
}
