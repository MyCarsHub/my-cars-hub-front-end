import { afterEach, beforeEach, vi } from 'vitest';

class IntersectionObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
}

/**
 * O JSDOM não tem `IntersectionObserver`. Chame dentro do `describe`: o falso vale só durante cada
 * teste. Os specs rodam com `isolate: false`, e um falso esquecido no `globalThis` muda o
 * comportamento de outros arquivos do mesmo worker.
 */
export function stubIntersectionObserver(): void {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', IntersectionObserverStub);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
}
