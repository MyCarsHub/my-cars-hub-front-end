/**
 * "Resolver parcela": what the rental company says happened to an overdue charge that never went to
 * the gateway. Money in cents, days as yyyy-MM-dd. Every field is optional on the charge: a server
 * from before it sends none, and the screen stays as it was.
 */
export type ChargeResolutionOutcome =
  /** The car was already back: not owed, not a loss, not a mark against the driver. */
  | 'NOT_OWED'
  /** Only some days were used: still overdue, for the value of those days. */
  | 'DAYS_USED'
  /** He will not pay: a loss of the company and an open debt of the driver. */
  | 'LOSS';

/** The answer that counts now. `canUndo`: nothing happened to the charge after it. */
export interface ChargeResolutionDto {
  readonly outcome: ChargeResolutionOutcome;
  readonly originalAmountCents: number;
  readonly daysUsed: number | null;
  readonly periodDays: number | null;
  readonly returnedOn: string | null;
  readonly note: string | null;
  readonly resolvedBy: { readonly userId: string | null; readonly name: string } | null;
  /** ISO instant. */
  readonly resolvedAt: string;
  readonly canUndo: boolean;
}

/** `POST /v1/rentals/{rentalId}/charges/{chargeId}/resolution`: each answer sends only its fields. */
export interface ChargeResolutionRequest {
  readonly outcome: ChargeResolutionOutcome;
  /** The value of the charge the person was looking at; another one now is a 409 `CHARGE_CHANGED`. */
  readonly expectedAmount: number;
  readonly returnedOn?: string;
  readonly daysUsed?: number;
  readonly amount?: number;
  readonly note?: string;
}

/** The same answer inside the body of finishing or canceling the rental. */
export interface ChargeResolutionOnClose extends ChargeResolutionRequest {
  readonly chargeId: string;
}

/** `GET /v1/drivers/{driverId}/debt`: what is overdue plus what became a loss. Fines stay out. */
export interface DriverDebtDto {
  readonly driverId: string;
  readonly totalCents: number;
  readonly overdueCents: number;
  readonly overdueCount: number;
  readonly lossCents: number;
  readonly lossCount: number;
  readonly charges: readonly DriverDebtLine[];
}

export interface DriverDebtLine {
  readonly chargeId: string;
  readonly rentalId: string;
  readonly kind: string;
  /** From zero; only on the charge of a period. */
  readonly periodIndex: number | null;
  readonly billingFrequency: 'DAILY' | 'WEEKLY' | 'MONTHLY' | null;
  readonly status: 'PAST_DUE' | 'LOSS';
  readonly amountCents: number;
  readonly dueDate: string | null;
  readonly plate: string | null;
  readonly brand: string | null;
  readonly model: string | null;
}
