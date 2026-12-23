import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** One month as the chart draws it: texts ready, heights as a share of the tallest bar. */
export interface MonthBar {
  readonly month: string;
  /** `dez` under the bars, `Dezembro` in the line at the foot. */
  readonly short: string;
  readonly long: string;
  readonly revenueText: string;
  readonly profitText: string;
  readonly revenuePct: number;
  readonly profitPct: number;
  readonly profitNegative: boolean;
  readonly aria: string;
}

/**
 * New look of "Recebido e lucro": two thick round bars per month and, at the foot, one white line
 * with the month being read. A loss draws no bar (the axis starts at zero) and keeps its signed
 * text in that line. The whole column is the button of its month.
 */
@Component({
  selector: 'app-month-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-1 flex-col min-w-0' },
  template: `
    <ul class="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-fg-body" aria-label="Legenda">
      <li class="inline-flex items-center gap-2">
        <i class="size-3 rounded-full bg-primary-500" aria-hidden="true"></i>Recebido
      </li>
      <li class="inline-flex items-center gap-2">
        <i class="size-3 rounded-full bg-success-500" aria-hidden="true"></i>Lucro
      </li>
    </ul>
    <div class="grid flex-1 auto-cols-fr grid-flow-col gap-2 lg:gap-5" data-bars>
      @for (bar of bars(); track bar.month; let i = $index) {
        <button
          type="button"
          data-month-bar
          class="press flex min-w-0 flex-col items-center gap-2.5 rounded-field text-sm focus-visible:outline-2
                 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
          [class]="bar.month === active() ? 'text-fg' : 'text-fg-muted'"
          [attr.aria-label]="bar.aria"
          [attr.aria-pressed]="bar.month === active()"
          (click)="pick.emit(bar.month)"
        >
          <span class="flex min-h-47.5 w-full flex-1 items-end justify-center gap-[3px] lg:min-h-57.5 lg:gap-1.5">
            <i
              class="bar-rise min-h-1.5 max-w-8.5 flex-1 rounded-full bg-primary-500"
              [style.--stagger-i]="i"
              [style.height.%]="bar.revenuePct"
            ></i>
            <i
              class="bar-rise max-w-8.5 flex-1 rounded-full bg-success-500"
              [class.min-h-1.5]="!bar.profitNegative"
              [style.--stagger-i]="i"
              [style.height.%]="bar.profitPct"
            ></i>
          </span>
          <span data-month-label>{{ bar.short }}</span>
        </button>
      }
    </div>
    @if (reading(); as bar) {
      <p
        data-active-readout
        aria-hidden="true"
        class="mt-5 flex min-h-13 items-center justify-between gap-2 rounded-full bg-black px-5 text-sm tabular-nums
               text-white dark:bg-white dark:text-black"
      >
        <span>{{ bar.long }}</span>
        <span class="whitespace-nowrap">{{ bar.revenueText }}</span>
        <b class="font-bold whitespace-nowrap">{{ bar.profitText }}</b>
      </p>
    }
  `,
})
export class MonthBars {
  readonly bars = input.required<readonly MonthBar[]>();
  readonly active = input<string | null>(null);
  readonly pick = output<string>();

  protected readonly reading = computed(
    () => this.bars().find((b) => b.month === this.active()) ?? null,
  );
}
