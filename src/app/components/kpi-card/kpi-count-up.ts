import { isPlatformBrowser } from '@angular/common';
import { DestroyRef, PLATFORM_ID, Signal, effect, inject, signal, untracked } from '@angular/core';

/** Duração da contagem. */
const COUNT_UP_MS = 700;

/** Sem `requestAnimationFrame`/`matchMedia` (SSR, jsdom) ou com movimento reduzido, salta ao final. */
function canAnimate(isBrowser: boolean): boolean {
  if (!isBrowser) return false;
  if (typeof requestAnimationFrame !== 'function' || typeof matchMedia !== 'function') return false;
  return !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The number on screen while it counts to `target`: from 0 on the first load, from the previous
 * number on later changes. `null` = nothing to count. Holds while `loading`. Needs an injection
 * context (the frame is cancelled with the component).
 */
export function countUp(
  target: Signal<number | null>,
  animate: Signal<boolean>,
  loading: Signal<boolean>,
  durationMs = COUNT_UP_MS,
): Signal<number | null> {
  const isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  const shown = signal<number | null>(null);
  let frame = 0;

  const cancel = (): void => {
    if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
    frame = 0;
  };

  const run = (to: number, moving: boolean): void => {
    cancel();
    const from = shown() ?? 0;
    if (!moving || !canAnimate(isBrowser) || from === to) {
      shown.set(to);
      return;
    }
    shown.set(from);
    const start = performance.now();
    const tick = (now: number): void => {
      const t = Math.min((now - start) / durationMs, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      shown.set(t >= 1 ? to : from + (to - from) * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };

  inject(DestroyRef).onDestroy(cancel);
  effect(() => {
    const to = target();
    const moving = animate();
    if (to === null) {
      untracked(() => {
        cancel();
        shown.set(null);
      });
      return;
    }
    if (loading()) return;
    untracked(() => run(to, moving));
  });

  return shown.asReadonly();
}
