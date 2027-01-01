import type { ChargeDue, ChargesDue, ChargesDueGroup } from '../types/charges-due.types';

/** Test: one line of `GET /v1/charges/due`, with fictitious people and cars. */
export function chargeDue(over: Partial<ChargeDue> = {}): ChargeDue {
  return {
    chargeId: 'c1',
    rentalId: 'r1',
    driverId: 'd1',
    driverName: 'marina duarte',
    vehicleId: 'v1',
    vehicleBrand: 'Chevrolet',
    vehicleModel: 'Onix 1.0',
    vehiclePlate: 'RTS2A10',
    kind: 'RENTAL_PERIOD',
    periodIndex: 3,
    status: 'PENDING',
    dueDate: '2026-12-31',
    daysLate: 0,
    owedCents: 65000,
    checkoutUrl: 'https://exemplo.com.br/pagar/2A10',
    hasWhatsapp: true,
    ...over,
  };
}

export const dueGroup = (...items: ChargeDue[]): ChargesDueGroup => ({
  count: items.length,
  amountCents: items.reduce((sum, item) => sum + item.owedCents, 0),
  items,
});

/** Test: the whole answer, on 31/12/2026; a group left out is empty. */
export function chargesDue(over: Partial<ChargesDue> = {}): ChargesDue {
  return {
    today: '2026-12-31',
    upcomingUntil: '2027-01-07',
    overdue: dueGroup(),
    dueToday: dueGroup(),
    upcoming: dueGroup(),
    ...over,
  };
}
