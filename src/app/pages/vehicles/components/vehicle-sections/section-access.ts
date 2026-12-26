import { computed, inject } from '@angular/core';

import { AccessService } from '../../../../services/access.service';
import { ROUTE_ACCESS, RouteAccess } from '../../../../services/route-access';
import type { SectionRow, VehicleSection } from './vehicle-sections.model';

/** The page behind each row that is about another area; a row without a rule is about the car. */
const NEEDS: Readonly<Record<string, RouteAccess>> = {
  return: ROUTE_ACCESS.vehicleResult,
  revenue: ROUTE_ACCESS.vehicleResult,
  expenses: ROUTE_ACCESS.expenses,
  financing: ROUTE_ACCESS.vehicleCosts,
  ipva: ROUTE_ACCESS.vehicleCosts,
  insurance: ROUTE_ACCESS.vehicleCosts,
  reimbursements: ROUTE_ACCESS.vehicleReimbursements,
  payout: ROUTE_ACCESS.owners,
  owner: ROUTE_ACCESS.owners,
  fines: ROUTE_ACCESS.vehicleFines,
  'next-maintenance': ROUTE_ACCESS.vehicleMaintenances,
  maintenances: ROUTE_ACCESS.vehicleMaintenances,
};

const opensForm = (row: SectionRow): boolean => row.link?.at(-1) === 'editar';

/** What the sections of a car show and offer to this access. Read once, in the component. */
export function sectionRights() {
  const access = inject(AccessService);
  const edits = computed(() => access.admits(ROUTE_ACCESS.vehicleForm));
  return {
    /** Opens the form of the car. */
    edits,
    /** Fills in the purchase amount and the financing, in the same form. */
    pays: computed(() => edits() && access.canChange('EXPENSES')),
    /** The rows of a hidden area go away, with the section if it was all; the form needs its key. */
    of(sections: readonly VehicleSection[]): readonly VehicleSection[] {
      const links = (row: SectionRow) =>
        edits() && (row.key !== 'owner' || access.canChange('PAYOUTS'));
      return sections
        .map((section) => ({
          ...section,
          rows: section.rows
            .filter((row) => !NEEDS[row.key] || access.admits(NEEDS[row.key]))
            .map((row) => (opensForm(row) && !links(row) ? { ...row, link: null } : row)),
        }))
        .filter((section) => section.rows.length > 0);
    },
  };
}
