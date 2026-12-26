import { computed, signal } from '@angular/core';

import { type FieldsLock, LOCKED_WHY, UNSEEN_VALUE } from '../../components/form-field/locked-fields';
import { formatBrl } from '../../pipes/brl.pipe';
import { recordRights } from '../../services/record-rights';
import type { Vehicle } from '../../types/vehicle.types';

type StoredMoney = Pick<Vehicle, 'purchasePrice' | 'documentOwnerIsCompany'>;

/**
 * What the form of the car only reads. In a new car the team fills in the purchase amount and the
 * owner; in a stored one the amount asks for expenses, and the owner for payouts, because it changes
 * who is paid. IPVA, insurance and financing are expenses in both. Same rule as the server
 * (`VehicleStaffFields`).
 *
 * Create it in an injection context.
 */
export function vehicleFormLocks() {
  const expenses = recordRights('EXPENSES');
  const payouts = recordRights('PAYOUTS');
  const stored = signal<StoredMoney | null>(null);

  return {
    /** Fills in IPVA, insurance and financing. */
    pays: expenses.change,
    price: computed<FieldsLock | null>(() => {
      const car = stored();
      if (!car || expenses.change()) return null;
      const paid = car.purchasePrice;
      const value =
        paid === undefined ? UNSEEN_VALUE : paid === null ? 'Não informado' : formatBrl(paid);
      return { rows: [{ label: 'Valor pago', value }], why: LOCKED_WHY.expenses };
    }),
    /** Whose document the car has; the name comes from the owners list, which may be hidden. */
    owner: computed<FieldsLock | null>(() => {
      const car = stored();
      if (!car || payouts.change()) return null;
      const value =
        car.documentOwnerIsCompany === false ? 'De outra pessoa ou empresa' : 'Da minha empresa';
      return { rows: [{ label: 'Documento do carro', value }], why: LOCKED_WHY.payouts };
    }),
    hold: (car: StoredMoney): void => stored.set(car),
  };
}
