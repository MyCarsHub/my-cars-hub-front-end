import { DestroyRef, inject, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';

/**
 * The numbers above a list (cards and tab counts), each from its own request to an API the app
 * already has. One that fails is `null`, shown as a dash, and never takes the others with it.
 *
 * Loading again (after an action in a row) keeps the numbers on screen until the new ones arrive.
 * Create it in an injection context. `ListTotals<'nextDue', string>` for a fact that is not a
 * number, like the day drawn on a card.
 */
export class ListTotals<K extends string, V = number> {
  private readonly values = signal<Partial<Record<K, V | null>>>({});
  private readonly pending = signal(true);
  private requests = new Subscription();

  /** No answer yet for at least one number of the first load. */
  readonly loading = this.pending.asReadonly();

  private readonly life = inject(DestroyRef);

  constructor() {
    this.life.onDestroy(() => this.requests.unsubscribe());
  }

  /** `null` = not known (loading or failed). */
  of(key: K): V | null {
    return this.values()[key] ?? null;
  }

  load(sources: Readonly<Record<K, Observable<V | null>>>): void {
    if (this.life.destroyed) return;
    this.requests.unsubscribe();
    this.requests = new Subscription();
    const entries = Object.entries(sources) as [K, Observable<V | null>][];
    let missing = entries.length;
    const settle = (key: K, value: V | null): void => {
      this.values.update((all) => ({ ...all, [key]: value }));
      missing -= 1;
      if (missing === 0) this.pending.set(false);
    };
    for (const [key, source] of entries) {
      this.requests.add(
        source.subscribe({
          next: (value) => settle(key, value),
          error: () => settle(key, null),
        }),
      );
    }
  }
}
