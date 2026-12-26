import { AccessNeed, PermissionArea, act, both, change } from './staff-permissions';

/** To delete a record: the key of deleting, and the area it is in. */
export const removeIn = (area: PermissionArea): AccessNeed =>
  both(act('RECORD_DELETE'), change(area));

/**
 * What an action asks when changing its area is not enough. The same needs the server asks for the
 * route behind it; apart from `ROUTE_ACCESS`, which is in the initial bundle.
 */
export const ACTION_ACCESS = {
  rentalCancel: both(act('RENTAL_CANCEL'), change('RENTALS')),
  // Deleting a rental also cancels its open charges.
  rentalDelete: both(removeIn('RENTALS'), act('CHARGE_DISCOUNT_CANCEL')),
  vehicleSell: both(act('VEHICLE_SELL'), change('VEHICLES')),
  vehicleDelete: removeIn('VEHICLES'),
  maintenanceDelete: removeIn('MAINTENANCE'),
  /** Discount, renegotiate and cancel a charge: money that will not come in. */
  chargeForgive: both(act('CHARGE_DISCOUNT_CANCEL'), change('CHARGES')),
  /** Send a charge to the payment company again, or ask it for the status. */
  chargeRetry: both(act('CHARGE_RETRY'), change('CHARGES')),
  /** Every lookup is paid. */
  fineLookup: both(act('FINE_PAID_LOOKUP'), change('FINES')),
  /** A paid fine is an expense. */
  finePay: change('FINES', 'EXPENSES'),
  /** Who takes the fine: it may become an expense of the company or a charge of the driver. */
  fineResponsibility: change('FINES', 'EXPENSES', 'CHARGES'),
} as const satisfies Record<string, AccessNeed>;
