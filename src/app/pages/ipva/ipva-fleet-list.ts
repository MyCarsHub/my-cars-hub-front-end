import { formatPlate } from '../../utils/display-format';

/** Quantos anos para trás a página oferece, além do próximo. */
export const IPVA_PAST_YEARS = 2;

/** Próximo ano, o corrente e dois anteriores, do mais novo para o mais antigo. */
export function ipvaYearOptions(currentYear: number): number[] {
  const years: number[] = [];
  for (let y = currentYear + 1; y >= currentYear - IPVA_PAST_YEARS; y--) years.push(y);
  return years;
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function brlCents(cents: number | null | undefined): string {
  return cents == null ? '—' : BRL.format(cents / 100);
}

export function plateLabel(plate: string | null | undefined): string {
  return formatPlate(plate);
}
