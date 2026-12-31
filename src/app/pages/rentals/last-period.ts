import {
  RentalBillingFrequency,
  RentalChargeDto,
  RentalChargePreviewDto,
  RentalChargePreviewItemDto,
  RentalResponseDto,
} from '../../types/rental.types';
import { brl } from './charges-flex/charges-flex';
import { PeriodWords, plural } from './rental-wizard/wizard-format';
import { STEP_DAYS, billableDays, periodCount } from './rental-wizard/wizard-math';

/**
 * O último período do aluguel quando ele não fecha a semana ou o mês (PEND-0156).
 *
 * Espelha `RentalPeriodPricing` do backend: pela regra `USED_DAYS` ele custa valor × dias usados ÷
 * dias do período, HALF_UP uma vez só; pela regra antiga, inteiro. Aluguel novo segue a chave
 * `LAST_PERIOD_BY_DAYS`; o que já existe, o `lastPeriodRule` dele. Onde há prévia do servidor, é
 * ela quem diz ({@link previewPartial}). Regra ausente vale a antiga.
 */
export interface PartialPeriod {
  /** Dias usados. */
  used: number;
  /** Dias do período inteiro. */
  of: number;
}

/** Ajuda da frequência pela regra dos dias. */
export const LAST_PERIOD_HINT =
  'Se a última semana ou o último mês não fechar, cobra só os dias usados. O mês conta 30 dias.';

/** O último período incompleto cobrado por dias; `null` = todos valem o valor cheio. */
export function partialPeriod(days: number, freq: RentalBillingFrequency, byDays: boolean): PartialPeriod | null {
  const of = STEP_DAYS[freq];
  const used = days % of;
  return byDays && used > 0 ? { used, of } : null;
}

/** O mesmo, das datas do aluguel (fim exclusivo). */
export function partialBetween(
  start: string,
  end: string,
  freq: RentalBillingFrequency,
  byDays: boolean,
): PartialPeriod | null {
  return partialPeriod(billableDays(start, end), freq, byDays);
}

/** Quanto custa o período, em centavos. Uma cobrança de zero centavo não existe (regra do backend). */
export function partialCents(rateCents: number, partial: PartialPeriod | null | undefined): number {
  if (!partial || rateCents <= 0) return rateCents;
  return Math.max(1, Math.floor((rateCents * partial.used + Math.floor(partial.of / 2)) / partial.of));
}

/** Total do aluguel em `count` períodos, sem caução nem desconto. */
export function rentCents(rateCents: number, count: number, partial: PartialPeriod | null): number {
  return count > 0 ? rateCents * (count - 1) + partialCents(rateCents, partial) : 0;
}

/** "3 semanas", "2 semanas e 1 dia" ou, sem um período inteiro, "3 dias". */
export function periodsLabel(count: number, w: PeriodWords, partial: PartialPeriod | null | undefined): string {
  if (!partial) return plural(count, w.lower, w.lowerMany);
  const days = plural(partial.used, 'dia', 'dias');
  return count > 1 ? `${plural(count - 1, w.lower, w.lowerMany)} e ${days}` : days;
}

/** "3 × semanal", "2 × semanal + 1 dia". */
export function unitsCaption(count: number, unit: string, partial: PartialPeriod | null): string {
  if (!partial) return `${count} × ${unit}`;
  const days = plural(partial.used, 'dia', 'dias');
  return count > 1 ? `${count - 1} × ${unit} + ${days}` : days;
}

/** "1 dia de 7". */
export function usedLabel(partial: PartialPeriod): string {
  return `${plural(partial.used, 'dia', 'dias')} de ${partial.of}`;
}

// ------------------------------------------------------------------ prévia do servidor
function lastPeriod(charges: readonly RentalChargePreviewItemDto[]): RentalChargePreviewItemDto[] {
  const rent = charges.filter((c) => c.kind === 'RENTAL_PERIOD');
  const index = Math.max(...rent.map((c) => c.index));
  return rent.filter((c) => c.index === index);
}

/**
 * A regra que o SERVIDOR usou nesta prévia, lida do valor que ele cobrou no último período. O
 * `periodDays` sozinho não diz: ele vem também quando o período é cobrado inteiro. `null` = não dá
 * para saber (o período fecha, ou o backend é antigo).
 */
export function chargedByDays(
  charges: readonly RentalChargePreviewItemDto[],
  rateCents: number,
  freq: RentalBillingFrequency,
): boolean | null {
  const last = lastPeriod(charges);
  const days = last[0]?.periodDays;
  if (!days || days >= STEP_DAYS[freq]) return null;
  return last.reduce((sum, c) => sum + c.amountCents + (c.discountCents ?? 0), 0) < rateCents;
}

/** O último período incompleto que o servidor cobrou por dias, ou `null`. */
export function previewPartial(
  preview: Pick<RentalChargePreviewDto, 'charges'> | null | undefined,
  rateCents: number | undefined,
  freq: RentalBillingFrequency | undefined,
): PartialPeriod | null {
  if (!preview || !rateCents || !freq || !chargedByDays(preview.charges, rateCents, freq)) return null;
  return partialPeriod(lastPeriod(preview.charges)[0].periodDays ?? 0, freq, true);
}

/** ", 1 dia de 7" na cobrança do último período; vazio em todas as outras. */
export function usedSuffix(
  charge: Pick<RentalChargePreviewItemDto, 'kind' | 'periodDays'>,
  partial: PartialPeriod | null | undefined,
): string {
  return partial && charge.kind === 'RENTAL_PERIOD' && charge.periodDays === partial.used
    ? `, ${usedLabel(partial)}`
    : '';
}

/**
 * As linhas do valor no diálogo de confirmação do formulário: o de cada cobrança e, quando só a
 * última é menor por ser de poucos dias, o dela. `null` = nada a dizer além do resumo de sempre.
 */
export function lastChargeRows(
  charges: readonly RentalChargePreviewItemDto[],
  partial: PartialPeriod | null,
): Array<{ label: string; value: string }> | null {
  if (!partial) return null;
  const last = lastPeriod(charges);
  const others = charges.filter((c) => c.kind === 'RENTAL_PERIOD' && !last.includes(c));
  const amounts = new Set(others.map((c) => c.amountCents));
  if (last.length !== 1 || amounts.size > 1) return null;
  return [
    ...[...amounts].map((cents) => ({ label: 'Valor por cobrança', value: brl(cents) })),
    { label: 'Última cobrança', value: `${brl(last[0].amountCents)}, ${usedLabel(partial)}` },
  ];
}

// ------------------------------------------------------------------ aluguel que já existe
/**
 * ", 1 dia de 7" na última cobrança de um aluguel nascido na regra dos dias. A resposta do aluguel
 * não diz os dias de cada cobrança; saem das datas, e só enquanto ele nunca foi renovado (a
 * renovação põe períodos inteiros DEPOIS do incompleto, e as datas já não dizem qual ele é).
 */
export function rentalUsedSuffix(
  rental: Pick<
    RentalResponseDto,
    'startDate' | 'endDate' | 'billingFrequency' | 'lastPeriodRule' | 'renewalCount'
  > | null,
  charge: Pick<RentalChargeDto, 'kind' | 'periodIndex'>,
): string {
  if (!rental || rental.lastPeriodRule !== 'USED_DAYS' || rental.renewalCount) return '';
  const { startDate, endDate, billingFrequency } = rental;
  const partial = partialBetween(startDate, endDate, billingFrequency, true);
  const last = periodCount(startDate, endDate, billingFrequency) - 1;
  return partial && charge.kind === 'RENTAL_PERIOD' && charge.periodIndex === last ? `, ${usedLabel(partial)}` : '';
}
