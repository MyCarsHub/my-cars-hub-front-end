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
  private readonly requests = new Map<K, Subscription>();
  private readonly missing = new Set<K>();

  /** No answer yet for at least one number of the first load. */
  readonly loading = this.pending.asReadonly();

  private readonly life = inject(DestroyRef);

  constructor() {
    this.life.onDestroy(() => this.requests.forEach((request) => request.unsubscribe()));
  }

  /** `null` = not known (loading or failed). */
  of(key: K): V | null {
    return this.values()[key] ?? null;
  }

  /** The numbers on screen are of something else now (another car): back to loading. */
  clear(): void {
    this.values.set({});
    this.pending.set(true);
  }

  /** Only the numbers given are asked again; one left out keeps its value, or its request. */
  load(sources: Readonly<Partial<Record<K, Observable<V | null>>>>): void {
    if (this.life.destroyed) return;
    const entries = Object.entries(sources) as [K, Observable<V | null>][];
    for (const [key] of entries) {
      this.requests.get(key)?.unsubscribe();
      this.missing.add(key);
    }
    const settle = (key: K, value: V | null): void => {
      this.values.update((all) => ({ ...all, [key]: value }));
      this.missing.delete(key);
      if (this.missing.size === 0) this.pending.set(false);
    };
    for (const [key, source] of entries) {
      this.requests.set(
        key,
        source.subscribe({
          next: (value) => settle(key, value),
          error: () => settle(key, null),
        }),
      );
    }
  }
}
