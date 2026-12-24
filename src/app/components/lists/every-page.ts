import { EMPTY, Observable, expand, map } from 'rxjs';

import type { PagedResponse } from '../../types/paged.types';

/** The most the server gives at once: asking for more answers 100, without a word. */
export const EVERY_PAGE_SIZE = 100;
/** A stop for the loop: 2000 records. */
const MAX_PAGES = 20;

/**
 * Every record of a list of the server, for a select or to name the car of each row. `ask` requests
 * one page of `EVERY_PAGE_SIZE`. Emits each page as it arrives; a page that fails keeps the ones
 * that already came.
 */
export function everyPage<T>(
  ask: (page: number) => Observable<PagedResponse<T>>,
): Observable<readonly T[]> {
  return ask(0).pipe(
    expand((res) => {
      const next = (res.page ?? 0) + 1;
      const seen = next * (res.size || EVERY_PAGE_SIZE);
      const more = (res.content ?? []).length > 0 && seen < (res.total ?? 0);
      return more && next < MAX_PAGES ? ask(next) : EMPTY;
    }),
    map((res) => res.content ?? []),
  );
}
