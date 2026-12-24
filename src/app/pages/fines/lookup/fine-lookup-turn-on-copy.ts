import type { FineLookupFrequency, FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { missingRenavam } from '../../../types/fine-lookup-pending-fields';
import { brlFromCents } from '../../../utils/fine-display';
import { estimateVehicles, monthlyTotalCents, unitPrice, vehiclesLabel } from './fine-lookup-pricing-copy';

/** A conta de uma frequência, com os números do servidor. Sem o total dele, só o preço por veículo. */
export interface LookupBill {
  /** O número grande: o total do mês ou, sem ele, o preço de uma busca de um veículo. */
  readonly cents: number;
  readonly isTotal: boolean;
  /** Embaixo do número grande. */
  readonly sub: string;
  /** "R$ 64,32 por mês". */
  readonly amount: string;
  /** "R$ 5,36 por veículo × 12 veículos × 4 buscas"; `null` sem o total. */
  readonly math: string | null;
}

const TIMES: Record<FineLookupFrequency, string> = { MONTHLY: '', BIWEEKLY: ' × 2 buscas', WEEKLY: ' × 4 buscas' };

export const FREQUENCY_OPTIONS: readonly {
  readonly value: FineLookupFrequency;
  readonly name: string;
  readonly times: string;
}[] = [
  { value: 'MONTHLY', name: 'Mensal', times: '1 busca por veículo' },
  { value: 'BIWEEKLY', name: 'Quinzenal', times: '2 buscas por veículo' },
  { value: 'WEEKLY', name: 'Semanal', times: '4 a 5 buscas por veículo' },
];

/** `null`: nem o preço veio, e então não há o que confirmar. */
export function lookupBill(settings: FineLookupSettings, frequency: FineLookupFrequency): LookupBill | null {
  const unit = unitPrice(settings, frequency);
  if (unit === null) return null;
  const vehicles = estimateVehicles(settings);
  const total = monthlyTotalCents(settings, frequency);
  if (!total || !vehicles) {
    return {
      cents: unit,
      isTotal: false,
      sub: 'por veículo, a cada busca',
      amount: `${brlFromCents(unit)} por veículo, a cada busca`,
      math: null,
    };
  }
  return {
    cents: total,
    isTotal: true,
    sub: `por mês, com ${vehiclesLabel(vehicles)}`,
    amount: `${brlFromCents(total)} por mês`,
    math: `${brlFromCents(unit)} por veículo × ${vehiclesLabel(vehicles)}${TIMES[frequency]}`,
  };
}

const PAID_WHEN = 'Você paga só o que for conferido: o mês fecha e entra na próxima fatura da assinatura.';

/** De onde vem a conta: o bloco da página e a confirmação dizem o mesmo. */
export function estimateNote(settings: FineLookupSettings): string {
  const vehicles = estimateVehicles(settings);
  if (vehicles === 0) {
    return `Só entra veículo alugado no mês. No mês passado não houve nenhum${missing(settings)}, então ainda não dá para calcular o total.`;
  }
  if (!vehicles || !monthlyTotalCents(settings, 'MONTHLY')) return 'Só entra veículo alugado no mês.';
  return `É uma estimativa com ${vehicles === 1 ? 'o veículo alugado' : `os ${vehiclesLabel(vehicles)} alugados`} no mês passado.`;
}

/** O que a pessoa precisa saber antes de confirmar, na ordem em que pesa. */
export function turnOnNotes(
  settings: FineLookupSettings,
  frequency: FineLookupFrequency,
  dayIsGone: boolean,
): readonly string[] {
  const soon =
    frequency !== 'MONTHLY'
      ? 'Veículo ainda não conferido neste mês pode ser buscado já na próxima madrugada, pelo mesmo preço.'
      : dayIsGone
        ? 'O dia escolhido já passou neste mês: a primeira busca pode sair já na próxima madrugada.'
        : null;
  return [
    `${estimateNote(settings)} ${PAID_WHEN}`,
    soon,
    'Cada devolução pode ter mais uma busca, uns 30 dias depois, pelo mesmo preço.',
    'Multa em prazo de defesa e algumas de prefeitura podem não aparecer.',
  ].filter((note) => note !== null);
}

/** A estimativa deixa de fora quem não tem RENAVAM: sem dizer isso, "nenhum" pareceria errado. */
function missing(settings: FineLookupSettings): string {
  return (missingRenavam(settings)?.count ?? 0) > 0 ? ' com RENAVAM' : '';
}
