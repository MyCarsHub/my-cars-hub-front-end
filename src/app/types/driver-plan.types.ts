import type { BillingInvoice } from './billing.types';

/** `/v1/driver/plan`: the plan of the driver with his own car. Money in cents, moments in UTC. */
export type DriverPlanStatus = 'NONE' | 'TRIAL' | 'ACTIVE' | 'PAYMENT_FAILED' | 'ENDED';
export type DriverPlanSaleState = 'OPEN' | 'NOT_ON_SALE' | 'SIGN_UP_CLOSED' | 'CAP_REACHED';

export interface DriverPlanTrial {
  state: 'AVAILABLE' | 'RUNNING' | 'USED' | 'UNAVAILABLE';
  days: number;
  endsAt: string | null;
  cardRequired: boolean;
}

export interface DriverPlan {
  status: DriverPlanStatus;
  active: boolean;
  onSale: boolean;
  /** Absent in a server older than the offer: `onSale` decides. */
  saleState?: DriverPlanSaleState;
  trial?: DriverPlanTrial;
  priceCents: number | null;
  nextChargeCents: number | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  checkoutPending: boolean;
  addressMissing: boolean;
  failureMessage: string | null;
  paymentMethod: {
    brand: string | null;
    last4: string | null;
    expMonth: number | null;
    expYear: number | null;
  } | null;
  openInvoice: {
    ref: string;
    amountCents: number;
    createdAt: string | null;
    payUrl: string | null;
  } | null;
  invoices: BillingInvoice[];
  providerDetailsAvailable: boolean;
}

export interface DriverPlanAddress {
  cep: string;
  street: string;
  number: string | null;
  complement: string | null;
  district: string;
  city: string;
  uf: string;
}

/** `GET /v1/driver/plan/address`: each field is null until he gives it. */
export type SavedPlanAddress = { [K in keyof DriverPlanAddress]: string | null };
