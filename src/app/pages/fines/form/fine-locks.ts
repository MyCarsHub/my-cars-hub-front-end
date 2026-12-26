import { type Signal, computed } from '@angular/core';

import { type FieldsLock, LOCKED_WHY, type LockedRow } from '../../../components/form-field/locked-fields';
import { formatBrl } from '../../../pipes/brl.pipe';
import { recordRights } from '../../../services/record-rights';
import type { Fine, FineStatus } from '../../../types/fine.types';
import { fullDate, rentalPeriodLabel } from '../../../utils/fine-display';
import { FINE_STATUS_META } from '../../../utils/status-maps';

/** Between these two the debt is the same: whoever changes the fine may move it. */
const OWED: readonly FineStatus[] = ['PENDING', 'CONTESTED'];

const WHY_DRIVER = 'Só quem pode mexer em gastos ou em cobranças troca o motorista desta multa.';

/**
 * What the edit of a fine only reads. The amount, the due date and settling it are money that goes
 * out, and ask for expenses; taking the fine from a driver changes who owes, and asks for expenses or
 * charges. A new fine has nothing locked. Same rule as the server (`FineStaffFields`).
 *
 * Create it in an injection context.
 */
export function fineLocks(stored: Signal<Fine | null>, driverName: Signal<string>) {
  const expenses = recordRights('EXPENSES');
  const charges = recordRights('CHARGES');
  const read = <T>(rows: (fine: Fine) => T | null) =>
    computed(() => {
      const fine = stored();
      return fine && !expenses.change() ? rows(fine) : null;
    });
  const movesDriver = (): boolean => expenses.change() || charges.change();

  return {
    money: read<FieldsLock>((f) => ({
      rows: [
        { label: 'Valor', value: formatBrl(f.amountCents) },
        { label: 'Vencimento', value: f.dueDate ? fullDate(f.dueDate) : 'Não informado' },
      ],
      why: LOCKED_WHY.expenses,
    })),
    /** A fine already paid or cancelled stays as it is. */
    status: read<FieldsLock>((f) => (OWED.includes(f.status) ? null : statusLock(f))),
    /** The situations this person may choose; `null` = all of them. */
    statuses: read<readonly FineStatus[]>(() => OWED),
    driver: computed<FieldsLock | null>(() => {
      const fine = stored();
      if (!fine?.driverId || movesDriver()) return null;
      return { rows: [{ label: 'Motorista', value: driverName() || 'Informado' }], why: WHY_DRIVER };
    }),
    rental: computed<FieldsLock | null>(() => {
      const fine = stored();
      if (!fine?.rental || movesDriver()) return null;
      return { rows: [{ label: 'Aluguel', value: rentalPeriodLabel(fine.rental) }], why: WHY_DRIVER };
    }),
  };
}

function statusLock(fine: Fine): FieldsLock {
  const rows: LockedRow[] = [{ label: 'Situação', value: FINE_STATUS_META[fine.status].label }];
  if (fine.paidDate) rows.push({ label: 'Data do pagamento', value: fullDate(fine.paidDate) });
  return { rows, why: LOCKED_WHY.expenses };
}
