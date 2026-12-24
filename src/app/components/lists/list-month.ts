import { computed, signal } from '@angular/core';

import { monthTitle, shiftMonth } from '../../utils/expenses-view';
import type { ListUrl } from './list-url';

/** The month in the address, `2026-12`. */
export const MONTH_PARAM = 'mes';

/**
 * The month of a list that shows one month at a time, for `app-period-stepper` in the slot
 * `listPeriod` of the toolbar. It opens on `current` and goes up to `last` (both `yyyy-MM`).
 */
export class ListMonth {
  private readonly month = signal('');
  private readonly way = signal(0);

  readonly value = this.month.asReadonly();
  /** `1` = went forward, `-1` = back: the title slides to that side. */
  readonly direction = this.way.asReadonly();
  readonly title = computed(() => monthTitle(this.month()));
  readonly canNext = computed(() => this.month() < this.last);

  constructor(
    private readonly current: string,
    private readonly last: string,
  ) {
    this.month.set(current);
  }

  /** `false` when there is no such month to show. */
  step(delta: 1 | -1): boolean {
    if (delta > 0 && !this.canNext()) return false;
    this.way.set(delta);
    this.month.set(shiftMonth(this.month(), delta));
    return true;
  }

  /** An old or hand-typed address opens the current month. */
  read(url: Pick<ListUrl, 'text'>): void {
    const month = url.text(MONTH_PARAM);
    const good = /^20\d{2}-(0[1-9]|1[0-2])$/.test(month) && month <= this.last;
    this.month.set(good ? month : this.current);
  }

  /** What the address keeps: nothing for the current month. */
  param(): string {
    return this.month() === this.current ? '' : this.month();
  }
}
