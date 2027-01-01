import type { ChargeKind, ChargeStatus } from './rental.types';

/** The three groups of `GET /v1/charges/due`. They never overlap. */
export type ChargesDueGroupKey = 'overdue' | 'dueToday' | 'upcoming';

/** One open charge. The phone of the driver is not here: `hasWhatsapp` only says that there is one. */
export interface ChargeDue {
  readonly chargeId: string;
  readonly rentalId: string;
  readonly driverId: string;
  readonly driverName: string | null;
  readonly vehicleId: string;
  readonly vehicleBrand: string | null;
  readonly vehicleModel: string | null;
  readonly vehiclePlate: string | null;
  readonly kind: ChargeKind;
  /** From zero; only on the charge of a period. */
  readonly periodIndex: number | null;
  /** `FAILED` was not generated: it comes in `overdue` even before its due date, and is not late. */
  readonly status: Extract<ChargeStatus, 'PENDING' | 'PAST_DUE' | 'FAILED'>;
  /** `yyyy-MM-dd`; `null` only on an old charge. */
  readonly dueDate: string | null;
  readonly daysLate: number;
  /** What is still to be paid. */
  readonly owedCents: number;
  /** `null` = no link that can be paid. */
  readonly checkoutUrl: string | null;
  readonly hasWhatsapp: boolean;
}

export interface ChargesDueGroup {
  /** Every charge of the group, not only the ones of this page. */
  readonly count: number;
  readonly amountCents: number;
  readonly items: readonly ChargeDue[];
}

/** `GET /v1/charges/due`, cut by the day in Brasília (`today`). */
export type ChargesDue = Readonly<Record<ChargesDueGroupKey, ChargesDueGroup>> & {
  readonly today: string;
  readonly upcomingUntil: string;
};
