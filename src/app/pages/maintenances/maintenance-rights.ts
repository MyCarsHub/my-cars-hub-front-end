import { inject } from '@angular/core';

import { AccessService } from '../../services/access.service';
import { ACTION_ACCESS } from '../../services/action-access';
import { ROUTE_ACCESS } from '../../services/route-access';

/** What the person may do with a maintenance of a list. Create it in an injection context. */
export function maintenanceRights() {
  const access = inject(AccessService);
  return {
    change: (): boolean => access.canChange('MAINTENANCE'),
    /** Also who only corrects the cost of one; without it, the row has no menu. */
    edit: (): boolean => access.admits(ROUTE_ACCESS.maintenanceEdit),
    remove: (): boolean => access.meets(ACTION_ACCESS.maintenanceDelete),
  };
}
