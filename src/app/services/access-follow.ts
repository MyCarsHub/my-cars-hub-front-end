import { Signal, effect, inject, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

import { AccessSyncService } from './access-sync.service';
import { TEAM_ROLE } from './route-access';
import { SessionService } from './session.service';

const pathOf = (url: string): string => url.split(/[?#]/, 1)[0];

/**
 * Keeps the menu of who works for the owner true while the tab stays open. A promotion makes the
 * server refuse nothing, so no answer would ever tell: opening another page, opening the menu of
 * the phone and pressing the side menu (the returned function) ask for the access again.
 *
 * It never leaves the page: an open form stays as it is, and the next page answers to its guard.
 * Create it in an injection context.
 */
export function followAccess(menuOpen: Signal<boolean>): () => void {
  const sync = inject(AccessSyncService);
  const session = inject(SessionService);
  const router = inject(Router);

  const look = (): void => {
    const role = session.getCompanyRoleFromToken();
    // Only these two are given and taken by the owner of the company.
    if (role === 'MANAGER' || role === TEAM_ROLE) sync.reread().subscribe();
  };

  let path = pathOf(router.url);
  router.events
    .pipe(
      filter((event) => event instanceof NavigationEnd),
      takeUntilDestroyed(),
    )
    .subscribe((event) => {
      const next = pathOf(event.urlAfterRedirects);
      if (next === path) return;
      path = next;
      look();
    });
  effect(() => {
    if (menuOpen()) untracked(look);
  });
  return look;
}
