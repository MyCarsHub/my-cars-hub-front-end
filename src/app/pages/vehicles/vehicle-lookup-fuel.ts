import { VEHICLE_FUEL_OPTIONS, type VehicleFuel } from '../../types/vehicle.types';

/**
 * Combustível do provedor de placa → enum local, em MELHOR ESFORÇO: o
 * contrato manda texto livre ("Gasolina", "Álcool"…). Sem correspondência,
 * o campo simplesmente não é preenchido — nunca inventamos valor.
 */
export function mapLookupFuel(raw: string | null): VehicleFuel | null {
  if (!raw) return null;
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (normalized === 'ALCOOL') return 'ETANOL';
  const match = VEHICLE_FUEL_OPTIONS.find(
    (opt) =>
      opt.value === normalized ||
      opt.label
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase() === normalized,
  );
  return match?.value ?? null;
}
