import { inject } from '@angular/core';

import { AccessService } from './access.service';
import type { PermissionArea } from './staff-permissions';

/**
 * PEND-0146, the ONE switch: does the row of a rental show its amount to who has no Cobranças, and
 * the row of a maintenance its cost to who has no Gastos? Until the owner decides, no. The server
 * leaves both out of the answer too, so a yes also asks for its side.
 */
const SHOWS_WITHOUT_THE_AREA = false;

/**
 * Whether the rows of a list show their amount in R$. Hidden means no column and no label, never an
 * empty amount. Only the team loses it: the driver keeps the amounts of the own rentals.
 *
 * Create it in an injection context.
 */
export function rowAmounts(area: Extract<PermissionArea, 'CHARGES' | 'EXPENSES'>): () => boolean {
  const access = inject(AccessService);
  return () => SHOWS_WITHOUT_THE_AREA || !access.isTeam() || access.canSee(area);
}
