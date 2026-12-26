import type { FineSeverity, FineStatus } from './fine.types';

/** `/v1/driver/fines` and `/v1/driver/fine-lookup`: the fines of the driver's own car. Cents. */
export interface DriverFine {
  id: string;
  source: 'MANUAL' | 'LOOKUP';
  /** Only what he wrote by hand can be edited or deleted. */
  editable: boolean;
  description: string;
  infractionDate: string;
  amountCents: number;
  severity: FineSeverity | null;
  points: number | null;
  infractionCode: string | null;
  location: string | null;
  dueDate: string | null;
  status: FineStatus;
  paidDate: string | null;
  notes: string | null;
  autoNumber: string | null;
  issuingAgency: string | null;
  createdDate: string | null;
}

export interface DriverFineBody {
  description: string;
  infractionDate: string;
  amountCents: number;
  severity: FineSeverity;
  points: number | null;
  infractionCode: string | null;
  location: string | null;
  dueDate: string | null;
  status: FineStatus;
  paidDate: string | null;
  notes: string | null;
  confirmDuplicate?: boolean;
}

export interface DriverFinesSummary {
  openCount: number;
  openCents: number;
}

export interface DriverPage<T> {
  content: T[];
  page: number;
  size: number;
  total: number;
}

export type DriverLookupResult = 'DONE' | 'CAR_NOT_FOUND' | 'WAITING' | 'FAILED' | 'RUNNING';

export interface DriverLookup {
  id: string;
  date: string;
  checkedAt: string | null;
  result: DriverLookupResult;
  /** One of the public bases did not answer: something may be missing. */
  partial: boolean;
  finesFound: number;
  finesCreated: number;
  free: boolean;
  /** What was charged; 0 = nothing. */
  priceCents: number;
  unlistedFines: { agency: string | null; amountCents: number | null }[];
}

export interface DriverLookupStatus {
  hasCar: boolean;
  planActive: boolean;
  canLookupNow: boolean;
  blockedReason: string | null;
  nextIsFree: boolean;
  nextPriceCents: number;
  paidPriceCents: number;
  freePerMonth: number;
  freeUsedThisMonth: number;
  freeAgainOn: string | null;
  lookupsThisMonth: number;
  monthlyLimit: number;
  last: DriverLookup | null;
}
