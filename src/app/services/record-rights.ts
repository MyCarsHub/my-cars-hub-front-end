import { inject } from '@angular/core';

import { AccessService } from './access.service';
import { removeIn } from './action-access';
import type { PermissionArea } from './staff-permissions';

/**
 * What the person may do with the records of one area: create and correct them, and delete them.
 * Every list and detail of the area asks here. Create it in an injection context.
 */
export function recordRights(area: PermissionArea) {
  const access = inject(AccessService);
  return {
    change: (): boolean => access.canChange(area),
    remove: (): boolean => access.meets(removeIn(area)),
  };
}
