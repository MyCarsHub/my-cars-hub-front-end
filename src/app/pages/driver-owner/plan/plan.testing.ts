import type { DriverPlan, SavedPlanAddress } from '../../../types/driver-plan.types';
import type { DriverLookup, DriverLookupStatus } from '../../../types/driver-fine.types';

export function driverPlan(over: Partial<DriverPlan> = {}): DriverPlan {
  return {
    status: 'NONE',
    active: false,
    onSale: true,
    saleState: 'OPEN',
    trial: { state: 'AVAILABLE', days: 7, endsAt: null, cardRequired: false },
    priceCents: 2990,
    nextChargeCents: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    checkoutPending: false,
    addressMissing: false,
    failureMessage: null,
    paymentMethod: null,
    openInvoice: null,
    invoices: [],
    providerDetailsAvailable: true,
    ...over,
  };
}

export const ADDRESS: SavedPlanAddress = {
  cep: '01001000',
  street: 'Rua Exemplo',
  number: '100',
  complement: null,
  district: 'Centro',
  city: 'São Paulo',
  uf: 'SP',
};

const USED = { state: 'UNAVAILABLE', days: 7, endsAt: null, cardRequired: false } as const;
const CARD = { brand: 'visa', last4: '4242', expMonth: 8, expYear: 2029 };

export const ACTIVE_PLAN = driverPlan({
  status: 'ACTIVE',
  active: true,
  trial: USED,
  nextChargeCents: 3526,
  currentPeriodEnd: '2027-01-21T02:30:00',
  paymentMethod: CARD,
  invoices: [
    {
      ref: 'inv-1',
      number: 'M-1',
      createdAt: '2026-12-21T13:00:00',
      amountCents: 2990,
      status: 'PAID',
      cardBrand: 'visa',
      cardLast4: '4242',
      pdfUrl: null,
      hostedUrl: 'https://pay.example.test/inv-1',
    },
  ],
});

export const FAILED_PLAN = driverPlan({
  status: 'PAYMENT_FAILED',
  trial: USED,
  failureMessage: 'O cartão não tinha limite.',
  paymentMethod: CARD,
  openInvoice: {
    ref: 'inv-2',
    amountCents: 2990,
    createdAt: '2026-12-21T13:00:00',
    payUrl: 'https://pay.example.test/inv-2',
  },
});

export function lookupStatus(over: Partial<DriverLookupStatus> = {}): DriverLookupStatus {
  return {
    hasCar: true,
    planActive: true,
    canLookupNow: true,
    blockedReason: null,
    nextIsFree: true,
    nextPriceCents: 0,
    paidPriceCents: 536,
    freePerMonth: 1,
    freeUsedThisMonth: 0,
    freeAgainOn: null,
    lookupsThisMonth: 0,
    monthlyLimit: 5,
    last: null,
    ...over,
  };
}

export function lookup(over: Partial<DriverLookup> = {}): DriverLookup {
  return {
    id: 'l-1',
    date: '2026-12-10',
    checkedAt: '2026-12-10T12:00:00',
    result: 'DONE',
    partial: false,
    finesFound: 0,
    finesCreated: 0,
    free: false,
    priceCents: 536,
    unlistedFines: [],
    ...over,
  };
}
