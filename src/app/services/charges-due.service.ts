import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, defer, expand, filter, map, reduce } from 'rxjs';

import { environment } from '../../environments/environment';
import { EVERY_PAGE_SIZE, companyOnScreen } from '../components/lists/every-page';
import type { ChargesDue, ChargesDueGroup, ChargesDueGroupKey } from '../types/charges-due.types';
import { ownedErrors } from './http-errors.context';

/** A stop for the loop: a thousand charges of each group. */
const MAX_PAGES = 10;
const GROUPS: readonly ChargesDueGroupKey[] = ['overdue', 'dueToday', 'upcoming'];

/**
 * The open charges of the company by due date: late, today and the next days
 * (`GET /v1/charges/due`). Only for who sees charges; the caller asks `AccessService` first and
 * shows the failure itself. Keeps nothing: every screen reads its own, and a late answer after a
 * company switch is dropped.
 */
@Injectable({ providedIn: 'root' })
export class ChargesDueService {
  private readonly http = inject(HttpClient);

  /** Every charge of every group; with `group`, the other two come with no item. One request up to 100. */
  read(group?: ChargesDueGroupKey): Observable<ChargesDue> {
    return defer(() => {
      const asked = companyOnScreen();
      return this.page(0, group).pipe(
        expand((due, index) => {
          const next = index + 1;
          const more = (group ? [group] : GROUPS).some((key) => next * EVERY_PAGE_SIZE < due[key].count);
          return more && next < MAX_PAGES && companyOnScreen() === asked
            ? this.page(next, group)
            : EMPTY;
        }),
        reduce<ChargesDue, ChargesDue | null>((all, due) => (all ? joined(all, due) : due), null),
        filter(() => companyOnScreen() === asked),
        map((all) => all as ChargesDue),
      );
    });
  }

  private page(page: number, group?: ChargesDueGroupKey): Observable<ChargesDue> {
    let params = new HttpParams().set('page', page).set('size', EVERY_PAGE_SIZE);
    if (group) params = params.set('group', group);
    return this.http.get<ChargesDue>(`${environment.apiUrl}/charges/due`, {
      params,
      context: ownedErrors(),
    });
  }
}

function joined(all: ChargesDue, due: ChargesDue): ChargesDue {
  const add = (key: ChargesDueGroupKey): ChargesDueGroup => ({
    ...all[key],
    items: [...all[key].items, ...due[key].items],
  });
  return { ...all, overdue: add('overdue'), dueToday: add('dueToday'), upcoming: add('upcoming') };
}
