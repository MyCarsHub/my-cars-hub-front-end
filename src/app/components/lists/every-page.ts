import { EMPTY, Observable, defer, expand, filter, map, reduce } from 'rxjs';

import type { PagedResponse } from '../../types/paged.types';

/** The most the server gives at once: asking for more answers 100, without a word. */
export const EVERY_PAGE_SIZE = 100;
/** A stop for the loop: 2000 records. */
const MAX_PAGES = 20;

/** The company on screen: pages of two companies are never one list. */
export const companyOnScreen = (): string | null =>
  typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem('selectedCompanyId');

/**
 * Every record of a list of the server. `ask` requests one page of `EVERY_PAGE_SIZE`; up to that
 * many records it is one request. Answers once, with everything: a page that fails is an error,
 * never a shorter list. After a company switch no further page is asked and nothing is answered.
 */
export function everyPage<T>(
  ask: (page: number) => Observable<PagedResponse<T>>,
): Observable<PagedResponse<T>> {
  return defer(() => {
    const asked = companyOnScreen();
    return ask(0).pipe(
      expand((res, index) => {
        const next = index + 1;
        const more =
          (res.content ?? []).length > 0 &&
          next * (res.size || EVERY_PAGE_SIZE) < (res.total ?? 0);
        return more && next < MAX_PAGES && companyOnScreen() === asked ? ask(next) : EMPTY;
      }),
      reduce<PagedResponse<T>, PagedResponse<T> | null>((all, res) => {
        const content = [...(all?.content ?? []), ...(res.content ?? [])];
        return { content, page: 0, size: content.length, total: res.total ?? content.length };
      }, null),
      filter(() => companyOnScreen() === asked),
      map((all) => all as PagedResponse<T>),
    );
  });
}
