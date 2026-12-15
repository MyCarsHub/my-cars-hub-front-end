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
    priceCents: { BIWEEKLY: 290, WEEKLY: 390, MANUAL: 290 },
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

/** Uso do mês (FEAT-0617): dezembro, R$ 8,70 de R$ 50,00, 3 buscas. */
export function lookupUsage(over: Partial<FineLookupUsage> = {}): FineLookupUsage {
  return {
    month: '2026-12',
    lookupEnabled: true,
    manualAvailable: true,
    unavailableReason: null,
    manualUnitPriceCents: 290,
    manualCapCents: 5000,
    manualSpentCents: 870,
    manualBilledCents: 870,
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
    priceCents: 290,
    canLookupNow: true,
    blockedReason: null,
    limitReason: null,
    limitAvailableOn: null,
    ...over,
  };
}
