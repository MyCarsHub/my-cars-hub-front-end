import { inject } from '@angular/core';

import { AccessService } from '../../services/access.service';
import { recordRights } from '../../services/record-rights';
import { ROUTE_ACCESS } from '../../services/route-access';
import type { VehicleIncident } from '../../types/vehicle-incident.types';
import type { OfferedTransition } from './incident-status-card';

/**
 * What the person may do with an incident. It lives in the area of the inspections, and its values
 * belong to who changes Gastos. Create it in an injection context.
 */
export function incidentRights() {
  const access = inject(AccessService);
  const { change, remove } = recordRights('INSPECTIONS');
  const values = (): boolean => access.canChange('EXPENSES');
  return {
    /** Register, attach, and what happened. */
    change,
    remove,
    edit: (): boolean => access.admits(ROUTE_ACCESS.incidentEdit),
    /** Estimate, deductible, final cost, indemnity and who paid. */
    values,
    seesValues: (): boolean => access.canSee('EXPENSES'),
    /**
     * A step that asks a value is for who may write it, or when it is already stored. Who only
     * writes the values takes those steps and no other.
     */
    step: (incident: VehicleIncident, step: OfferedTransition): boolean => {
      const asksValue = step.needsActualCost || step.needsIndemnified;
      if (values()) return change() || (asksValue && access.canSee('INSPECTIONS'));
      const stored = step.needsActualCost ? incident.actualCostCents : incident.indemnifiedAmountCents;
      return change() && (!asksValue || stored != null);
    },
  };
}
