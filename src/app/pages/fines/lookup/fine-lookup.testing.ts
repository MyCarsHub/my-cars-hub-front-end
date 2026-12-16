import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import type {
  FineLookupRun,
  FineLookupUsage,
  FineLookupVehicleStatus,
} from '../../../types/fine-lookup.types';

/** Resposta do GET da busca de multas para as specs (FEAT-0597). */
export function lookupSettings(over: Partial<FineLookupSettings> = {}): FineLookupSettings {
  return {
    frequency: 'MONTHLY',
    effectiveFrequency: 'MONTHLY',
    manualCapCents: 5000,
    manualCapMaxCents: 20000,
    paidFrequenciesAvailable: true,
    unavailableReason: null,
    lookupEnabled: true,
    priceCents: { MONTHLY: 536, BIWEEKLY: 536, WEEKLY: 536, MANUAL: 536 },
    unitPriceCents: 536,
    estimateVehicles: 12,
    estimatedMonthlyCents: { MONTHLY: 6432, BIWEEKLY: 12864, WEEKLY: 25728 },
    dayOfMonth: null,
    weekday: null,
    nextRunDate: null,
    ...over,
  };
}

export function lookupRun(over: Partial<FineLookupRun> = {}): FineLookupRun {
  return {
    runId: 'run-1',
    vehicleId: 'v-1',
    date: '2026-12-02',
    checkedAt: '2026-12-02T12:00:00Z',
    trigger: 'SCHEDULED',
    outcome: 'COMPLETED',
    finesFound: 0,
    finesCreated: 0,
    billedCents: null,
    ...over,
  };
}

/** Uso do mês (FEAT-0617): dezembro, 3 buscas avulsas ao preço de `manualUnitPriceCents`, limite de R$ 50,00. */
export function lookupUsage(over: Partial<FineLookupUsage> = {}): FineLookupUsage {
  return {
    month: '2026-12',
    lookupEnabled: true,
    manualAvailable: true,
    unavailableReason: null,
    manualUnitPriceCents: 390,
    manualCapCents: 5000,
    manualSpentCents: 1170,
    manualBilledCents: 1170,
    manualLookups: 4,
    capWarningThresholdCents: 4000,
    capWarningSent: false,
    vehicleManualLimit: 5,
    vehiclesChecked: 25,
    newFines: 1,
    lookups: 28,
    lastRun: lookupRun(),
    nextPassAt: '2027-01-02T12:00:00Z',
    ...over,
  };
}

export function vehicleStatus(over: Partial<FineLookupVehicleStatus> = {}): FineLookupVehicleStatus {
  return {
    vehicleId: 'v-1',
    queryable: true,
    lastRun: lookupRun(),
    manualLookupsThisMonth: 2,
    manualLimit: 5,
    priceCents: 390,
    canLookupNow: true,
    blockedReason: null,
    limitReason: null,
    limitAvailableOn: null,
    ...over,
  };
}
