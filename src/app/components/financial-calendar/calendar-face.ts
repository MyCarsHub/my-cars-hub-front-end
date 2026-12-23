import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { CalendarTileLabels, DayCell } from './financial-calendar';

/**
 * New look of the rental calendar: bare days with a green dash for money in and a rose one for
 * money out, today painted, and the three totals of the month at the foot with the same dashes.
 */
@Component({
  selector: 'app-calendar-face',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="grid grid-cols-7 gap-y-1 text-center" data-calendar-board>
      @for (w of weekdays(); track $index) {
        <span class="pb-1 text-sm text-fg-muted" [attr.aria-label]="w.name" data-weekday>{{ w.letter }}</span>
      }
      @for (cell of cells(); track $index) {
        @if (cell.isPad) {
          <span></span>
        } @else {
          <button
            type="button"
            class="press flex h-11.5 min-w-0 flex-col items-center justify-center gap-1 rounded-full text-base/5 tabular-nums
                   focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
            [class]="dayInk(cell)"
            [class.ring-2]="selectedDate() === cell.date"
            [class.ring-primary-500]="selectedDate() === cell.date"
            [attr.aria-label]="describe()(cell)"
            [attr.aria-current]="cell.isToday ? 'date' : null"
            [attr.data-today]="cell.isToday ? '' : null"
            (click)="pick.emit(cell)"
          >
            {{ cell.dayOfMonth }}
            <span class="flex h-[3px] gap-[3px]" aria-hidden="true">
              @if (cell.inCount > 0) {
                <i data-dot="in" class="w-3 rounded-full" [class]="cell.isToday ? 'bg-white' : 'bg-success-500'"></i>
              }
              @if (cell.outCount > 0) {
                <i data-dot="out" class="w-3 rounded-full" [class]="cell.isToday ? 'bg-black' : 'bg-rose-500'"></i>
              }
            </span>
          </button>
        }
      }
    </div>
    <dl class="mt-5 grid grid-cols-3 gap-2">
      <div class="min-w-0" data-tile="in">
        <dt class="text-xs/4.5 text-fg-muted min-[375px]:text-sm/4.5">{{ labels().in }}</dt>
        <dd class="mt-1 text-base/6 break-words tabular-nums text-fg">{{ inText() }}</dd>
        <i class="mt-2 block h-[3px] w-6 rounded-full bg-success-500" aria-hidden="true"></i>
      </div>
      <div class="min-w-0" data-tile="out">
        <dt class="text-xs/4.5 text-fg-muted min-[375px]:text-sm/4.5">{{ labels().out }}</dt>
        <dd class="mt-1 text-base/6 break-words tabular-nums text-fg">{{ outText() }}</dd>
        <i class="mt-2 block h-[3px] w-6 rounded-full bg-rose-500" aria-hidden="true"></i>
      </div>
      <div class="min-w-0" data-tile="balance">
        <dt class="text-xs/4.5 text-fg-muted min-[375px]:text-sm/4.5">{{ labels().balance }}</dt>
        <dd class="mt-1 text-base/6 break-words tabular-nums text-fg">{{ balanceText() }}</dd>
        <i class="mt-2 block h-[3px] w-6 rounded-full bg-brand-blue" aria-hidden="true"></i>
      </div>
    </dl>
  `,
})
export class CalendarFace {
  readonly cells = input.required<readonly DayCell[]>();
  readonly weekdays = input.required<readonly { letter: string; name: string }[]>();
  readonly labels = input.required<CalendarTileLabels>();
  readonly inText = input.required<string>();
  readonly outText = input.required<string>();
  readonly balanceText = input.required<string>();
  readonly selectedDate = input<string | null>(null);
  /** Accessible name of a day; the calendar owns the sentence, the same in both looks. */
  readonly describe = input.required<(cell: DayCell) => string>();
  readonly pick = output<DayCell>();

  protected dayInk(cell: DayCell): string {
    if (cell.isToday) return 'bg-primary-500 text-white';
    return cell.inCount + cell.outCount > 0 ? 'text-fg' : 'text-fg-muted';
  }
}
