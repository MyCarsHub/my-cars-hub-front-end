import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';

import { TEAM_HOME } from '../utils/home-route';
import { AccessSyncService } from './access-sync.service';
import { AccessService } from './access.service';

/**
 * `/inicio`: reads the access of the team if the session does not have it yet, and goes to the first
 * area the person sees. Whoever has none stays on this page, which nothing refuses: no loop.
 */
export const teamHomeGuard: CanActivateFn = () => {
  const router = inject(Router);
  const access = inject(AccessService);
  return inject(AccessSyncService)
    .ensure()
    .pipe(
      map(() => {
        const home = access.home();
        return home === TEAM_HOME || router.createUrlTree([home]);
      }),
    );
};
