import { brlFromCents } from '../../../utils/fine-display';
import {
  FineLookupFrequency,
  FineLookupSettings,
} from '../../../types/fine-lookup-settings.types';

/**
 * Preço da busca de multas, sempre por veículo e com o total da frota (nunca um preço solto):
 * "R$ 5,36 por veículo × 12 veículos = R$ 64,32 por mês". Os números vêm do servidor; aqui só
 * se monta a frase.
 */

export function vehiclesLabel(n: number): string {
  return n === 1 ? '1 veículo' : `${n} veículos`;
}

/** "R$ 5,36 por veículo × 3 veículos = R$ 16,08" (com `suffix`, p. ex. " por mês"). */
export function perVehicleTotal(unitCents: number, vehicles: number, suffix = ''): string {
  return `${brlFromCents(unitCents)} por veículo × ${vehiclesLabel(vehicles)} = ${brlFromCents(unitCents * vehicles)}${suffix}`;
}

/** Buscas por mês de cada frequência, para a folha de confirmação. */
export const LOOKUPS_PER_MONTH: Record<FineLookupFrequency, string> = {
  MONTHLY: '1 busca por veículo',
  BIWEEKLY: '2 buscas por veículo',
  WEEKLY: '4 a 5 buscas por veículo',
};

const MULTIPLIER: Record<FineLookupFrequency, number> = { MONTHLY: 1, BIWEEKLY: 2, WEEKLY: 4 };

/** O preço por busca de um veículo: o campo novo, ou o da frequência quando o servidor ainda não o manda. */
export function unitPrice(settings: FineLookupSettings, frequency?: FineLookupFrequency): number | null {
  const own = frequency ? settings.priceCents[frequency] : undefined;
  return settings.unitPriceCents ?? own ?? null;
}

/** Veículos da estimativa, ou `null` sem o campo. */
export function estimateVehicles(settings: FineLookupSettings): number | null {
  return typeof settings.estimateVehicles === 'number' ? settings.estimateVehicles : null;
}

/** Total mensal estimado da frequência: o do servidor; senão preço × veículos × buscas. */
export function monthlyTotalCents(settings: FineLookupSettings, frequency: FineLookupFrequency): number | null {
  const fromServer = settings.estimatedMonthlyCents?.[frequency];
  if (typeof fromServer === 'number') return fromServer;
  const unit = unitPrice(settings, frequency);
  const n = estimateVehicles(settings);
  return unit === null || n === null ? null : unit * n * MULTIPLIER[frequency];
}

/** Dica da opção: preço por veículo e total da frota por mês. */
export function frequencyPriceHint(settings: FineLookupSettings, frequency: FineLookupFrequency): string {
  const unit = unitPrice(settings, frequency);
  const n = estimateVehicles(settings);
  const total = monthlyTotalCents(settings, frequency);
  if (unit === null) return 'Paga por veículo';
  if (n === null || total === null) return `${brlFromCents(unit)} por veículo`;
  const buscas = frequency === 'MONTHLY' ? '' : frequency === 'BIWEEKLY' ? ' × 2 buscas' : ' × 4 a 5 buscas';
  return `${brlFromCents(unit)} por veículo × ${vehiclesLabel(n)}${buscas} = ${brlFromCents(total)} por mês`;
}
