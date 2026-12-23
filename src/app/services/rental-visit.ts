import { DestroyRef, WritableSignal, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MonoTypeOperatorFunction, Observable, Subject, takeUntil } from 'rxjs';

/**
 * The time one rental stays open on its page. The address can go from one rental to another without
 * the page being created again, and nothing of the first may act on the second: neither a dialog
 * left open, nor an answer that was still on its way.
 */
export class RentalVisit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly left = new Subject<void>();
  private readonly resets: (() => void)[] = [];

  constructor() {
    // Leaving the page also ends the visit: a slow delete must not navigate a page that is gone.
    this.destroyRef.onDestroy(() => this.left.next());
  }

  /** What belongs to the open rental goes back, on the next one, to the value it has now. */
  startsOver<T extends readonly unknown[]>(
    ...signals: { [K in keyof T]: WritableSignal<T[K]> }
  ): void {
    for (const own of signals as readonly WritableSignal<unknown>[]) {
      const closed = own();
      this.resets.push(() => own.set(closed));
    }
  }

  leave(): void {
    this.left.next();
    for (const reset of this.resets) reset();
  }

  /** A read: it is cancelled when its rental leaves the screen. */
  whileOpen<T>(): MonoTypeOperatorFunction<T> {
    return (source) => source.pipe(takeUntil(this.left), takeUntilDestroyed(this.destroyRef));
  }

  /**
   * A write: the server goes on with it, and only the answer is ignored when its rental is no longer
   * open. An error nobody claims is still told by the interceptor.
   */
  ifStillOpen<T>(): MonoTypeOperatorFunction<T> {
    return (source) =>
      new Observable<T>((out) => {
        const gone = this.left.subscribe(() => out.complete());
        source.subscribe({
          next: (value) => out.next(value),
          error: (err: unknown) => out.error(err),
          complete: () => out.complete(),
        });
        return () => gone.unsubscribe();
      });
  }
}
