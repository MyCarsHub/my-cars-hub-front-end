import { HttpErrorResponse } from '@angular/common/http';
import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LEAVE_TO, lostAnswer } from './lost-answer';

describe('lost answer', () => {
  it.each([
    [0, true],
    [502, true],
    [409, false],
    [400, false],
  ])('status %i: is the outcome unknown? %s', (status, unknown) => {
    expect(lostAnswer(new HttpErrorResponse({ status }))).toBe(unknown);
  });
});

describe('leaving for the payment provider', () => {
  const assign = vi.fn();
  const leave = (url: string) => TestBed.inject(LEAVE_TO)(url);

  beforeEach(() => {
    assign.mockClear();
    TestBed.configureTestingModule({
      providers: [
        // TestBed itself needs the real document, so only its window is another one.
        {
          provide: DOCUMENT,
          useFactory: () =>
            new Proxy(document, {
              get: (doc, key) => {
                if (key === 'defaultView') return { location: { assign } };
                const value: unknown = Reflect.get(doc, key, doc);
                return typeof value === 'function' ? value.bind(doc) : value;
              },
            }),
        },
      ],
    });
  });

  it.each([
    'https://checkout.stripe.com/c/pay/cs_test_1',
    'https://billing.stripe.com/p/session/test_1',
    'https://invoice.stripe.com/i/acct_1/test_1',
  ])('goes to %s', (url) => {
    expect(leave(url)).toBe(true);
    expect(assign).toHaveBeenCalledWith(url);
  });

  it.each([
    'http://checkout.stripe.com/c/pay/cs_test_1',
    'https://checkout.stripe.com.example.test/c/pay',
    'https://checkout.stripe.com@example.test/c/pay',
    'https://example.test/checkout.stripe.com',
    'https://checkout.stripe.com:8443/c/pay',
    'https://dashboard.stripe.com/',
    'javascript:alert(1)',
    '/c/pay',
    '',
  ])('refuses %s', (url) => {
    expect(leave(url)).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });
});
