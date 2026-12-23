import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ScrollLock } from './scroll-lock.service';

describe('ScrollLock', () => {
  let lock: ScrollLock;

  beforeEach(() => {
    document.body.style.overflow = 'auto';
    lock = TestBed.inject(ScrollLock);
  });

  afterEach(() => (document.body.style.overflow = ''));

  it('trava no primeiro e devolve o overflow que a página tinha', () => {
    const release = lock.hold();
    expect(document.body.style.overflow).toBe('hidden');

    release();
    expect(document.body.style.overflow).toBe('auto');
  });

  it.each([
    ['o de cima primeiro', [1, 0]],
    ['o de baixo primeiro', [0, 1]],
  ])('dois popups, fechando %s: a página só volta no último', (_, order) => {
    const releases = [lock.hold(), lock.hold()];
    expect(lock.count()).toBe(2);

    releases[order[0]]();
    expect(document.body.style.overflow).toBe('hidden');

    releases[order[1]]();
    expect(document.body.style.overflow).toBe('auto');
    expect(lock.count()).toBe(0);
  });

  it('soltar duas vezes não solta o popup que continua aberto', () => {
    const first = lock.hold();
    lock.hold();

    first();
    first();

    expect(document.body.style.overflow).toBe('hidden');
    expect(lock.count()).toBe(1);
  });
});
