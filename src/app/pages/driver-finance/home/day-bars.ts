import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** One day as the chart draws it: texts ready, height as a share of the tallest bar. */
export interface DayBar {
  readonly key: string;
  readonly label: string;
  /** Written over the bar; empty for a day still to come. */
  readonly value: string;
  readonly pct: number;
  /** `hit` = the goal of the day was reached, or the best day; `quiet` = beside a best one. */
  readonly tone: 'base' | 'hit' | 'quiet';
  readonly aria: string;
  readonly current?: boolean;
  readonly disabled?: boolean;
}

/**
 * Seven days, or the last five weeks, as thick round bars, with the goal as a dashed line. Users:
 * "Minha semana" (each bar opens its day), "Seus melhores dias" and the weeks of Metas (only read). `app-month-bars` draws two bars
 * per month, with its own legend, so it cannot show this.
 */
@Component({
  selector: 'app-day-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <!-- The space between the bars belongs to the buttons: 44px of touch on a 360px phone. -->
    <div
      class="relative -mx-2.5 grid h-40 @lg:-mx-2"
      [class]="bars().length > 5 ? 'grid-cols-7' : 'grid-flow-col auto-cols-fr'"
      data-day-bars
    >
      @if (goalPct(); as goal) {
        <!-- The label of the day (28px) is under the axis; the value (24px) is over the tallest bar. -->
        <span
          aria-hidden="true"
          class="pointer-events-none absolute inset-x-1.5 top-6 bottom-7 @lg:inset-x-2"
          data-goal-line
        >
          <i
            class="absolute inset-x-0 border-t border-dashed border-fg-muted"
            [style.bottom.%]="goal"
          ></i>
        </span>
      }
      @for (bar of bars(); track bar.key; let i = $index) {
        <button
          type="button"
          class="relative flex min-w-0 flex-col items-center justify-end rounded-field px-1.5 text-sm @lg:px-2
                 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
          [class]="pickable() && !bar.disabled ? 'press cursor-pointer' : ''"
          [disabled]="!pickable() || bar.disabled"
          [attr.aria-label]="bar.aria"
          (click)="pick.emit(bar.key)"
        >
          <span class="h-6 whitespace-nowrap text-xs text-fg-muted tabular-nums">{{
            bar.value
          }}</span>
          <span class="flex w-full min-h-0 flex-1 items-end" [class.max-w-11]="bars().length <= 5">
            <i
              class="bar-rise block min-h-1 w-full rounded-xl"
              [class]="
                bar.tone === 'hit'
                  ? 'bg-success-500'
                  : bar.tone === 'quiet'
                    ? 'bg-chip-neutral'
                    : 'bg-primary-500'
              "
              [style.--stagger-i]="i"
              [style.height.%]="bar.pct"
            ></i>
          </span>
          <span
            class="h-7 pt-2"
            [class]="bar.current ? 'font-semibold text-fg' : 'text-fg-muted'"
            >{{ bar.label }}</span
          >
        </button>
      }
    </div>
  `,
})
export class DayBars {
  readonly bars = input.required<readonly DayBar[]>();
  /** Height of the goal line, 0 to 100; `null` = no goal. */
  readonly goalPct = input<number | null>(null);
  readonly pickable = input(false);
  readonly pick = output<string>();
}
