import type { ActivatedRoute } from '@angular/router';
import { EMPTY, type Observable, defer, distinctUntilChanged, map, startWith } from 'rxjs';

/**
 * The record in the address: the one it opened with, then each other one it changes to. The router
 * keeps the page alive between two records of the same route, so a page that reads its id only once
 * goes on showing, and saving, the first.
 */
export function routeIds(route: ActivatedRoute): Observable<string | null> {
  return defer(() => {
    const first = route.snapshot.paramMap.get('id');
    // A route with only its snapshot (as the specs build it) never changes.
    return (route.paramMap ?? EMPTY).pipe(
      map((params) => params.get('id')),
      startWith(first),
      distinctUntilChanged(),
    );
  });
}
