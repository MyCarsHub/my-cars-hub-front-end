import type { SpecStripItem } from '../../../../components/core/spec-strip/spec-strip';
import { formatBrl } from '../../../../pipes/brl.pipe';
import { VEHICLE_FUEL_OPTIONS, Vehicle } from '../../../../types/vehicle.types';
import { pendenciaKm } from '../../vehicle-page.model';

/** FEAT-0695 (V212): o câmbio do carro; `null` quando não foi informado. */
export type VehicleTransmission = 'MANUAL' | 'AUTOMATIC' | 'CVT' | 'AUTOMATED';

export const TRANSMISSION_LABEL: Record<VehicleTransmission, string> = {
  MANUAL: 'Manual',
  AUTOMATIC: 'Automático',
  CVT: 'CVT',
  AUTOMATED: 'Automatizado',
};

/**
 * O que o herói lê do veículo além do `Vehicle` de hoje: o câmbio (FEAT-0695) e o retrato
 * FIPE (V89). Opcionais porque resposta antiga não traz nenhum dos dois.
 */
export type HeroVehicle = Vehicle & {
  readonly transmission?: VehicleTransmission | null;
  /** `price` em CENTAVOS; `null` quando o catálogo não tem o carro. */
  readonly fipe?: { readonly price: number | null } | null;
};

/** Traçados Tabler (viewBox 24, traço 1.8) das pranchas VdCel e VdDesk. */
const ICON = {
  km: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0M13.41 10.59l2.59 -2.59M7 12a5 5 0 0 1 5 -5',
  fuel: 'M14 11h1a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0v-7l-3 -3M4 20v-14a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v14M3 20l12 0M18 7v1a1 1 0 0 0 1 1h1M4 11l10 0',
  gear: 'M5 6m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M12 6m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M19 6m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M5 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M12 18m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M5 8l0 8M12 8l0 8M19 8v2a2 2 0 0 1 -2 2h-12',
  tag: 'M7.5 7.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3z',
} as const;

/**
 * A faixa do herói: KM, Combustível, Câmbio e FIPE. Vazio sai como traço (`app-spec-strip`).
 * A FIPE é o valor que o backend guardou, só formatado: a tela nunca calcula FIPE.
 */
export function heroSpecs(v: HeroVehicle): readonly SpecStripItem[] {
  const fuel = VEHICLE_FUEL_OPTIONS.find((o) => o.value === v.fuel)?.label ?? null;
  const transmission = v.transmission ? (TRANSMISSION_LABEL[v.transmission] ?? null) : null;
  const fipe = v.fipe?.price;
  return [
    {
      label: 'Hodômetro',
      value: v.hodometer == null ? null : pendenciaKm(v.hodometer),
      icon: ICON.km,
    },
    { label: 'Combustível', value: fuel, icon: ICON.fuel },
    { label: 'Câmbio', value: transmission, icon: ICON.gear },
    { label: 'FIPE', value: fipe == null ? null : formatBrl(fipe), icon: ICON.tag },
  ];
}
