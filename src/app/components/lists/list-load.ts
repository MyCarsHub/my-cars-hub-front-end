import { DestroyRef, Signal, effect, inject, untracked } from '@angular/core';
import { Observable, Subscription } from 'rxjs';

import { UiNext } from '../../services/ui-next.service';
import { ListUrl, pageInstead } from './list-url';

export interface ListLoadOptions<R> {
  /** The page on screen, 0-based: the last one that answered. */
  readonly page: Signal<number>;
  request(page: number): Observable<R>;
  /** New look: the address into the filters of the page. */
  readFilters(url: ListUrl): void;
  /** New look: the filters as the address keeps them (`ListUrl.save`). */
  filters(): Readonly<Record<string, string | boolean>>;
  /** New look: the cards and the counts of the tabs. */
  loadTotals(): void;
  answered?(): void;
  failed?(error: unknown): void;
}

/**
 * How a list loads: one request at a time, and in the new look the filters and the page in the
 * address. Create it in a field of the page, call `start()` in `ngOnInit` and `reload(page)` after
 * every filter or page change.
 *
 * - A new request drops the one before; leaving the page drops the one on its way, so a late answer
 *   never writes over the list of another page.
 * - `retry()` asks again for the page that failed, not for the last one that loaded.
 * - The key of the new look may arrive after the page: the address and the totals start then.
 */
export class ListLoad<
  R extends {
    readonly content?: readonly unknown[];
    readonly total?: number;
    readonly size?: number;
  },
> {
  private readonly ui = inject(UiNext);
  private readonly life = inject(DestroyRef);
  private readonly url = new ListUrl();
  private request: Subscription | null = null;
  private asked = 0;
  private started = false;
  private begun = false;
  /** The person already chose a filter or a page: the screen wins over the address. */
  private touched = false;

  constructor(private readonly options: ListLoadOptions<R>) {
    this.life.onDestroy(() => this.request?.unsubscribe());
    effect(() => {
      if (this.ui.on()) untracked(() => this.keyArrived());
    });
  }

  start(): void {
    this.started = true;
    if (this.ui.on()) {
      this.begin();
      this.load(this.url.page());
    } else {
      this.load(0);
    }
  }

  /** The address asks for another page than the one on screen: someone else changed it. */
  pageMoved(): boolean {
    return this.url.page() !== this.asked;
  }

  reload(page: number): void {
    this.touched = true;
    if (this.ui.on()) this.url.save(this.options.filters(), page);
    this.load(page);
  }

  /** The numbers above usually failed with the list: they are asked again too. */
  retry(): void {
    this.reload(this.ui.on() ? this.asked : this.options.page());
    if (this.ui.on()) this.options.loadTotals();
  }

  private begin(): void {
    this.begun = true;
    this.options.readFilters(this.url);
    this.url.remember();
    this.options.loadTotals();
  }

  private keyArrived(): void {
    if (!this.started || this.begun) return;
    if (this.touched) {
      this.begun = true;
      this.url.save(this.options.filters(), this.asked);
      this.options.loadTotals();
      return;
    }
    const before = JSON.stringify(this.options.filters());
    this.begin();
    const page = this.url.page();
    // The first load already asked for this very list.
    if (page !== this.asked || JSON.stringify(this.options.filters()) !== before) this.load(page);
  }

  private load(page: number): void {
    if (this.life.destroyed) return;
    this.asked = page;
    this.request?.unsubscribe();
    this.request = this.options.request(page).subscribe({
      next: (answer) => {
        this.options.answered?.();
        const instead = this.ui.on() ? pageInstead(answer, page) : null;
        if (instead !== null) this.reload(instead);
      },
      error: (error: unknown) => this.options.failed?.(error),
    });
  }
}
