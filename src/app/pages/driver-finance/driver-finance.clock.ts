import { Injectable, inject } from '@angular/core';
import { liveDay } from '../../utils/live-day';
import { DRIVER_FINANCE_TODAY } from './driver-finance.source';

/**
 * "Hoje" of a finance screen, as a SIGNAL (`liveDay`), so a Dashboard left open overnight does not
 * keep yesterday as "Hoje" while the popup already writes today's date.
 *
 * Provided per page (`providers: [DriverFinanceClock]`), so it reads the page's
 * `DRIVER_FINANCE_TODAY` (the demo pins one) and its timer dies with the page.
 */
@Injectable()
export class DriverFinanceClock {
  private readonly day = liveDay(inject(DRIVER_FINANCE_TODAY));

  readonly today = this.day.today;

  refresh(): void {
    this.day.refresh();
  }
}
