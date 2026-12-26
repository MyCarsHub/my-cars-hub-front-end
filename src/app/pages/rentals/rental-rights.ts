import { inject } from '@angular/core';

import { AccessService } from '../../services/access.service';
import { ACTION_ACCESS } from '../../services/action-access';

/**
 * What the person may do in the page of a rental, with the same needs the server asks. The driver
 * has none of them: his own page is another one. Create it in an injection context.
 */
export function rentalRights() {
  const access = inject(AccessService);
  return {
    /** Edit, start, renew, finish, contract and photos. */
    change: (): boolean => access.canChange('RENTALS'),
    cancel: (): boolean => access.meets(ACTION_ACCESS.rentalCancel),
    remove: (): boolean => access.meets(ACTION_ACCESS.rentalDelete),
    /** Values, charges and deposit. Without it the server does not even send them. */
    seesMoney: (): boolean => access.canSee('CHARGES'),
    /** Settle a charge, and everything of the deposit. */
    charge: (): boolean => access.canChange('CHARGES'),
    forgive: (): boolean => access.meets(ACTION_ACCESS.chargeForgive),
    retry: (): boolean => access.meets(ACTION_ACCESS.chargeRetry),
    note: (): boolean => access.canChange('NOTES'),
  };
}
