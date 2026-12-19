import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * The active vehicle filter of a list, as a removable chip ("ABC-1D23 · Fiat Uno  ×").
 *
 * An orange tint with no border (a filter, not a status). Renders nothing while
 * `label` is empty, so the page can place it unconditionally. The page owns the state
 * (`VehicleQueryFilter`) and reacts to `removed`.
 */
@Component({
  selector: 'app-vehicle-filter-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (label()) {
      <span
        data-vehicle-filter-chip
        class="inline-flex max-w-full min-w-0 items-center gap-1 min-h-[44px] pl-4 rounded-full
               bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-300
               text-sm font-medium"
      >
        <span class="sr-only">Filtrando pelo veículo</span>
        <span class="truncate">{{ label() }}</span>
        <button
          type="button"
          data-vehicle-filter-clear
          [attr.aria-label]="'Remover filtro do veículo ' + label()"
          (click)="removed.emit()"
          class="shrink-0 inline-flex items-center justify-center size-11 rounded-full
                 hover:bg-primary-100 dark:hover:bg-primary-500/25 focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-primary-400"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </span>
    }
  `,
})
export class VehicleFilterChip {
  /** "ABC-1D23 · Fiat Uno"; empty hides the chip. */
  readonly label = input('');
  readonly removed = output<void>();
}
