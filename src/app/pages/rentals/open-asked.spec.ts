import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { openAsked } from './open-asked';

const ready = signal(false);
const open = { charges: vi.fn(), renew: vi.fn(), complete: vi.fn(), note: vi.fn() };

@Component({ template: '' })
class Page {
  constructor() {
    openAsked(ready, open);
  }
}

describe('openAsked', () => {
  const enter = (trigger: string, state: Record<string, unknown> | undefined) => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Router,
          useValue: { currentNavigation: () => ({ trigger, extras: { state } }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(Page);
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    ready.set(false);
    for (const spy of Object.values(open)) spy.mockClear();
  });

  it('waits for the rental and opens once', () => {
    const fixture = enter('imperative', { rentalAsked: 'renew' });
    expect(open.renew).not.toHaveBeenCalled();
    ready.set(true);
    fixture.detectChanges();
    ready.set(false);
    fixture.detectChanges();
    ready.set(true);
    fixture.detectChanges();
    expect(open.renew).toHaveBeenCalledTimes(1);
    expect(open.complete).not.toHaveBeenCalled();
  });

  it.each([
    ['popstate', { rentalAsked: 'renew' }],
    ['imperative', undefined],
    ['imperative', { rentalAsked: 'delete' }],
  ])('%s with %o opens nothing', (trigger, state) => {
    ready.set(true);
    enter(trigger, state);
    for (const spy of Object.values(open)) expect(spy).not.toHaveBeenCalled();
  });
});
