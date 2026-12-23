import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

import { Icon } from '../icon/icon';

/** `done` finished · `current` the one in hand · `todo` still ahead · `late` past its day. */
export type TrackState = 'done' | 'current' | 'todo' | 'late';

const MARK: Record<TrackState, string> = {
  done: 'bg-emerald-600 text-white',
  current: 'bg-brand-blue text-on-brand-blue',
  todo: 'border border-dashed border-fg-faint text-fg-muted',
  late: 'bg-rose-600 text-white',
};

/** The 38px circle of a step or of a charge: a check, an alert or its number. Decorative. */
@Component({
  selector: 'app-track-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { 'aria-hidden': 'true', '[attr.data-state]': 'state()', '[class]': 'hostClass()' },
  template: `
    @switch (state()) {
      @case ('done') {
        <app-icon name="check" [size]="20" />
      }
      @case ('late') {
        <app-icon name="alert" [size]="20" />
      }
      @default {
        {{ label() }}
      }
    }
  `,
})
export class TrackMark {
  readonly state = input.required<TrackState>();
  /** What the circle says while it has no symbol: the number of the step, "C" for the deposit. */
  readonly label = input<string | number>('');

  protected readonly hostClass = computed(
    () =>
      `grid size-9.5 flex-none place-items-center rounded-full text-base tabular-nums ${MARK[this.state()]}`,
  );
}

/**
 * One step of a vertical track: the circle, the line to the next one (green once the step is done)
 * and the content beside it. Used in an `ol`: the progress and the history of a rental.
 *
 * ```html
 * <ol><li appTrackStep state="done">Reserva criada</li><li appTrackStep state="todo" [number]="2" last>…</li></ol>
 * ```
 */
@Component({
  selector: 'li[appTrackStep]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TrackMark],
  host: { class: 'relative block pl-13.5', '[class.pb-6.5]': '!last()' },
  template: `
    @if (!last()) {
      <span
        class="absolute top-10.5 bottom-1 left-4.5 w-0.5 rounded-full"
        [class]="state() === 'done' ? 'bg-emerald-600' : 'bg-surface-strong'"
        aria-hidden="true"
      ></span>
    }
    <app-track-mark class="absolute top-0.5 left-0" [state]="state()" [label]="number()" />
    <div class="min-h-11"><ng-content /></div>
  `,
})
export class TrackStep {
  readonly state = input.required<TrackState>();
  readonly number = input<string | number>('');
  readonly last = input(false, { transform: booleanAttribute });
}
