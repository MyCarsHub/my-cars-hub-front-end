import type {
  FineLookupPricing,
  FineLookupPricingChange,
  FineLookupPricingPreview,
  ProviderBalance,
} from '../../../types/admin-fines-pricing.types';

/** Dados fictícios do canvas PrecoMultasAdmin (15/12). */
export function pricing(p: Partial<FineLookupPricing> = {}): FineLookupPricing {
  return {
    effectiveFrom: '2026-12-01',
    marginCents: 100,
    sources: [
      { code: 'RENAINF', label: 'RENAINF', costCents: 210, enabled: true },
      { code: 'ESTADUAL', label: 'Estadual', costCents: 190, enabled: true },
      { code: 'RADAR', label: 'Radar', costCents: 36, enabled: true },
    ],
    sourcesCostCents: 436,
    unitCents: 536,
    scheduled: null,
    ...p,
  };
}

export function preview(
  unitCents = 556,
  p: Partial<FineLookupPricingPreview> = {},
): FineLookupPricingPreview {
  return {
    proposed: {
      ...pricing(),
      effectiveFrom: '2027-02-01',
      marginCents: unitCents - 436,
      unitCents,
    },
    unitCentsBefore: 536,
    deltaCents: unitCents - 536,
    example: {
      vehicles: 10,
      frequency: 'WEEKLY',
      lookupsPerMonth: 4,
      monthlyCentsBefore: 21_440,
      monthlyCents: 22_240,
    },
    ...p,
  };
}

export function change(p: Partial<FineLookupPricingChange> = {}): FineLookupPricingChange {
  return {
    id: 'h1',
    changedAt: '2026-12-16T17:02:00Z',
    changedBy: 'u1',
    changedByName: 'Lorran',
    effectiveFrom: '2027-01-01',
    field: 'marginCents',
    oldValue: '80',
    newValue: '100',
    ...p,
  };
}

export function balance(p: Partial<ProviderBalance> = {}): ProviderBalance {
  return {
    provider: 'DIRECTD',
    balanceCents: 8_640,
    toppedUpCents: 150_000,
    spentCents: 141_360,
    trackingSince: '2026-10-03T12:00:00Z',
    avgDailySpendCents: 1_440,
    daysLeft: 6,
    alertThresholdCents: 10_000,
    low: true,
    lastAlertSentAt: null,
    topups: [
      {
        id: 't1',
        amountCents: 50_000,
        toppedUpAt: '2026-12-01T12:00:00Z',
        note: 'Pix',
        createdBy: 'u1',
      },
    ],
    ...p,
  };
}
