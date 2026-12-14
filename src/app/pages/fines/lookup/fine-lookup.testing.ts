import type { FineLookupSettings } from '../../../types/fine-lookup-settings.types';

/** Resposta do GET da consulta automática para as specs (FEAT-0597). */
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
    ...over,
  };
}
