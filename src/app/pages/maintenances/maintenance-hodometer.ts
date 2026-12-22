import { formatPtBrNumber } from '../../utils/ptbr-number';

/**
 * Casas decimais do hodômetro: NENHUMA. Km é inteiro no formulário, no payload e na
 * coluna do backend — `150,5 km` não existe, e por isso é recusado em vez de aceito e
 * arredondado.
 */
export const HODOMETER_DECIMALS = 0;

/**
 * Km do backend → texto editável, formatado pelo MESMO módulo que o campo lê de
 * volta: o que a edição carrega é exatamente o que a edição aceita.
 */
export function hodometerText(km: number | null | undefined): string {
  return km === null || km === undefined ? '' : formatPtBrNumber(km, HODOMETER_DECIMALS);
}
