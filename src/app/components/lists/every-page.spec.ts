import { Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PagedResponse } from '../../types/paged.types';
import { everyPage } from './every-page';
import { everyDriver, everyVehicle } from './every-record';

/** `total` records, 100 at a time, as the server gives them. */
const page = (index: number, total: number): PagedResponse<number> => ({
  content: Array.from({ length: Math.min(100, total - index * 100) }, (_, i) => index * 100 + i),
  page: index,
  size: 100,
  total,
});

afterEach(() => sessionStorage.clear());

describe('everyPage', () => {
  it('up to a hundred records is one request', () => {
    const ask = vi.fn((index: number) => of(page(index, 100)));
    everyPage(ask).subscribe();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('answers once, with every record', () => {
    const next = vi.fn();
    everyPage((index) => of(page(index, 230))).subscribe(next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0].content).toHaveLength(230);
    expect(next.mock.calls[0][0].total).toBe(230);
  });

  it('a later page that fails is an error, never a shorter list', () => {
    const next = vi.fn();
    const error = vi.fn();
    everyPage((index) =>
      index ? throwError(() => new Error('500')) : of(page(0, 130)),
    ).subscribe({ next, error });
    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('leaving cancels the page on its way and asks no other', () => {
    const second = new Subject<PagedResponse<number>>();
    const ask = vi.fn((index: number) => (index ? second : of(page(0, 300))));
    const subscription = everyPage(ask).subscribe();
    subscription.unsubscribe();
    expect(second.observed).toBe(false);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('after a company switch no further page is asked and nothing is answered', () => {
    sessionStorage.setItem('selectedCompanyId', 'a');
    const first = new Subject<PagedResponse<number>>();
    const ask = vi.fn((index: number) => (index ? of(page(index, 300)) : first));
    const next = vi.fn();
    everyPage(ask).subscribe(next);
    sessionStorage.setItem('selectedCompanyId', 'b');
    first.next(page(0, 300));
    first.complete();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('everyVehicle and everyDriver', () => {
  it('keep the filters on every page and stay out of the list of the screen', () => {
    const list = vi.fn(({ page: index = 0 }: { page?: number }, _options?: object) => of(page(index, 130)));
    const filters = { includePhoto: true, availableForRental: true, periodStart: 's', periodEnd: 'e' };
    everyVehicle({ list } as never, filters).subscribe();
    everyDriver({ list } as never, { availableForRental: true }).subscribe();
    expect(list.mock.calls).toEqual([
      [{ ...filters, page: 0, size: 100 }, { apart: true }],
      [{ ...filters, page: 1, size: 100 }, { apart: true }],
      [{ availableForRental: true, page: 0, size: 100 }, { apart: true }],
      [{ availableForRental: true, page: 1, size: 100 }, { apart: true }],
    ]);
  });
});
