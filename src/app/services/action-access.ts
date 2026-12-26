import { AccessNeed, PermissionArea, act, both, change } from './staff-permissions';

/** To delete a record: the key of deleting, and the area it is in. */
const remove = (area: PermissionArea): AccessNeed => both(act('RECORD_DELETE'), change(area));

/**
 * What an action asks when changing its area is not enough. The same needs the server asks for the
 * route behind it; apart from `ROUTE_ACCESS`, which is in the initial bundle.
 */
export const ACTION_ACCESS = {
  rentalCancel: both(act('RENTAL_CANCEL'), change('RENTALS')),
  // Deleting a rental also cancels its open charges.
  rentalDelete: both(remove('RENTALS'), act('CHARGE_DISCOUNT_CANCEL')),
  vehicleSell: both(act('VEHICLE_SELL'), change('VEHICLES')),
  vehicleDelete: remove('VEHICLES'),
  maintenanceDelete: remove('MAINTENANCE'),
} as const satisfies Record<string, AccessNeed>;
