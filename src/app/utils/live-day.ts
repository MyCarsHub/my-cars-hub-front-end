import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DestroyRef, PLATFORM_ID, type Signal, inject, signal } from '@angular/core';

/** How often an open screen re-checks the date (a night shift crosses midnight with it open). */
const TICK_MS = 60_000;

export interface LiveDay {
  readonly today: Signal<string>;
  refresh(): void;
}

/**
 * The business day of an open screen as a SIGNAL: it turns over at midnight and when the app comes
 * back to the foreground, so "Vence em 3 dias" is never yesterday's. Call it in an injection
 * context; the timer dies with whoever called. `read` is the clock of that area (a spec pins one).
 */
export function liveDay(read: () => string): LiveDay {
  const value = signal(read());
  // Equal strings do not notify: a tick inside the same day costs nothing.
  const refresh = (): void => value.set(read());
  if (isPlatformBrowser(inject(PLATFORM_ID))) {
    const doc = inject(DOCUMENT);
    const timer = setInterval(refresh, TICK_MS);
    const onVisible = (): void => {
      if (doc.visibilityState === 'visible') refresh();
    };
    doc.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      doc.removeEventListener('visibilitychange', onVisible);
    });
  }
  return { today: value.asReadonly(), refresh };
}
