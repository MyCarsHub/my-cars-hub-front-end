import { inject } from '@angular/core';

import { AccessService } from '../../services/access.service';
import { ACTION_ACCESS, removeIn } from '../../services/action-access';
import type { FineListItem } from '../../types/fine.types';
import type { FineRowView } from './fine-row';

/**
 * What the person may do with a fine, in the lists and in the detail: only correct it, or also turn
 * it into money (paid, who takes it, a charge of the driver). Create it in an injection context.
 */
export function fineRights() {
  const access = inject(AccessService);
  const change = (): boolean => access.canChange('FINES');
  const remove = (): boolean => access.meets(removeIn('FINES'));
  return {
    change,
    remove,
    /** Mark as paid: a paid fine becomes an expense. */
    pay: (): boolean => access.meets(ACTION_ACCESS.finePay),
    /** Say who takes the fine, and charge the driver. */
    decide: (): boolean => access.meets(ACTION_ACCESS.fineResponsibility),
    seesCharges: (): boolean => access.canSee('CHARGES'),
    /** The menu of a row or of the detail has at least one action. */
    any: (): boolean => change() || remove(),
  };
}

export type FineRights = ReturnType<typeof fineRights>;

/** The row still waits for somebody to say who pays, and this person may say it. */
export const mayDecide = (can: FineRights, fine: FineListItem): boolean =>
  !!fine.responsibilityPending && can.decide();

/** The driver took the fine, has no charge yet, and this person may create it. */
export const mayCharge = (can: FineRights, row: FineRowView): boolean =>
  row.canCharge && can.decide();

export const mayPay = (can: FineRights, fine: Pick<FineListItem, 'status'>): boolean =>
  fine.status === 'PENDING' && can.pay();
