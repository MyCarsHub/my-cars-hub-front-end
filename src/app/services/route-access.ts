import {
  AccessNeed,
  StaffPermissions,
  both,
  change,
  either,
  satisfies,
  see,
} from './staff-permissions';

/** The role of the token for a person of the team; what each one may do comes from `/auth/me`. */
export const TEAM_ROLE = 'STAFF';

/**
 * Who opens a page. The route guard and the menu item read the SAME declaration, so the menu never
 * offers what the route refuses.
 */
export interface RouteAccess {
  /** Roles that open it as a whole. The team is not one of them: it answers to `team`. */
  readonly roles: readonly string[];
  /** What a person of the team needs: `'MEMBER'` = being in the company, `null` = never. */
  readonly team: AccessNeed | 'MEMBER' | null;
  /**
   * About a car rented from a company: the driver who is in his OWN space does not open it. The role
   * of both drivers is the same, so `AccessService.admits` reads the kind of the space.
   */
  readonly rentedCar?: true;
}

const rentalCompany = (team: RouteAccess['team']): RouteAccess => ({
  roles: ['OWNER', 'MANAGER'],
  team,
});
const withDriver = (team: RouteAccess['team']): RouteAccess => ({
  roles: ['OWNER', 'MANAGER', 'DRIVER'],
  team,
});
const rentedCar = (team: RouteAccess['team']): RouteAccess => ({ ...withDriver(team), rentedCar: true });

/** The level each page asks is the one its own reading (or its form) asks on the server. */
export const ROUTE_ACCESS = {
  dashboard: rentalCompany(see('REPORTS')),
  reports: rentalCompany(see('REPORTS')),
  driverPanel: { roles: ['DRIVER'], team: null },
  /** The documents of the fleet, or the rentals with something due: each part shows by its own need. */
  dueAlerts: rentalCompany(either(see('VEHICLES'), see('CHARGES', 'RENTALS'))),

  rentals: rentedCar(see('RENTALS')),
  rentalForm: rentalCompany(change('RENTALS')),
  notes: rentalCompany(see('NOTES')),

  vehicles: rentalCompany(see('VEHICLES')),
  vehicleForm: rentalCompany(change('VEHICLES')),
  vehicleFines: rentalCompany(see('VEHICLES', 'FINES')),
  vehicleMaintenances: rentalCompany(see('VEHICLES', 'MAINTENANCE')),
  vehicleCosts: rentalCompany(see('VEHICLES', 'EXPENSES')),
  vehicleReimbursements: rentalCompany(see('VEHICLES', 'PAYOUTS')),
  vehicleResult: rentalCompany(see('VEHICLES', 'CHARGES', 'EXPENSES')),

  owners: rentalCompany(see('PAYOUTS')),
  ownerForm: rentalCompany(change('PAYOUTS')),
  maintenances: rentalCompany(see('MAINTENANCE')),
  maintenanceNew: rentalCompany(change('MAINTENANCE')),
  // Who changes costs and only sees maintenances still corrects the cost of one.
  maintenanceEdit: rentalCompany(
    either(change('MAINTENANCE'), both(see('MAINTENANCE'), change('EXPENSES'))),
  ),
  inspections: rentedCar(see('INSPECTIONS')),
  inspectionCapture: rentedCar(change('INSPECTIONS')),
  fines: rentalCompany(see('FINES')),
  fineForm: rentalCompany(change('FINES')),
  incidents: rentalCompany(see('INSPECTIONS')),
  incidentNew: rentalCompany(change('INSPECTIONS')),
  // Same rule as the maintenance: the values and the closing belong to who changes costs.
  incidentEdit: rentalCompany(
    either(change('INSPECTIONS'), both(see('INSPECTIONS'), change('EXPENSES'))),
  ),
  drivers: rentalCompany(see('DRIVERS')),
  driverForm: rentalCompany(change('DRIVERS')),

  /** Expenses, IPVA, insurances and financings are one area. */
  expenses: rentalCompany(see('EXPENSES')),
  expenseForm: rentalCompany(change('EXPENSES')),
  adjustments: rentalCompany(see('CHARGES')),
  adjustmentForm: rentalCompany(change('CHARGES')),
  rentalInvoices: rentalCompany(see('CHARGES')),

  // Never given by invite: the person could widen their own access.
  billing: { roles: ['OWNER'], team: null },
  billingReturn: rentalCompany(null),
  settings: rentalCompany(null),
  addCompany: rentalCompany(null),

  news: withDriver('MEMBER'),
  support: withDriver('MEMBER'),
} as const satisfies Record<string, RouteAccess>;

/** The one rule: does this role, with these permissions, open the page? Unknown role opens nothing. */
export function admits(
  access: RouteAccess,
  role: string | null,
  permissions: StaffPermissions,
): boolean {
  if (role === null) return false;
  if (access.roles.includes(role)) return true;
  if (role !== TEAM_ROLE || access.team === null) return false;
  return access.team === 'MEMBER' || satisfies(access.team, permissions);
}
