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

/**
 * Ajuda da frequência no formulário. `byDays` `null` = ainda não se sabe a regra da empresa ("Ver
 * como", antes da prévia do servidor): não se afirma nenhuma. Regra antiga = `null`, a frase de hoje.
 */
export function lastPeriodHint(byDays: boolean | null): string | null {
  if (byDays === null) return 'A semana tem 7 dias e o mês, 30. O valor da última aparece em Cobranças previstas.';
  return byDays ? 'Se a última semana ou o último mês não fechar, cobra só os dias usados. O mês conta 30 dias.' : null;
}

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

/** "São 3 semanas", "São 2 semanas e 1 dia" e, só pela regra dos dias, "É 1 dia". */
export function periodsVerb(count: number, partial: PartialPeriod | null | undefined): 'É' | 'São' {
  return partial && count === 1 && partial.used === 1 ? 'É' : 'São';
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
 * `periodDays` sozinho não diz: ele vem também quando o período é cobrado inteiro. Sem ele, o
 * backend é o de antes da regra. `null` = não dá para saber: o último período fecha.
 */
export function chargedByDays(
  charges: readonly RentalChargePreviewItemDto[],
  rateCents: number,
  freq: RentalBillingFrequency,
): boolean | null {
  const last = lastPeriod(charges);
  if (!last.length) return null;
  const days = last[0].periodDays;
  if (!days) return false;
  if (days >= STEP_DAYS[freq]) return null;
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
  const own = `${brl(last[0].amountCents)}, ${usedLabel(partial)}`;
  // Uma cobrança só: ela é "cada cobrança", e não a última de outras.
  if (!amounts.size) return [{ label: 'Valor por cobrança', value: own }];
  return [
    { label: 'Valor por cobrança', value: brl([...amounts][0]) },
    { label: 'Última cobrança', value: own },
  ];
}

// ------------------------------------------------------------------ aluguel que já existe
/** O que um aluguel precisa dizer para se saber qual cobrança dele saiu por dias. */
export type UsedDaysRental = Pick<
  RentalResponseDto,
  'startDate' | 'endDate' | 'billingFrequency' | 'lastPeriodRule' | 'renewalCount'
>;

type UsedDaysCharge = Pick<RentalChargeDto, 'kind' | 'periodIndex' | 'periodDays'>;

/**
 * O período incompleto de um aluguel nascido na regra dos dias, também depois de renovado. Os dias
 * vêm da própria cobrança (`periodDays`, que o servidor manda nas duas regras: por isso a do aluguel
 * decide). Sem eles saem das datas, e só enquanto ele nunca foi renovado: a renovação põe períodos
 * inteiros DEPOIS do incompleto, e as datas já não dizem qual ele é.
 */
function rentalPartial(rental: UsedDaysRental | null, charge: UsedDaysCharge): PartialPeriod | null {
  if (!rental || rental.lastPeriodRule !== 'USED_DAYS' || charge.kind !== 'RENTAL_PERIOD') return null;
  const { startDate, endDate, billingFrequency } = rental;
  if (charge.periodDays) return partialPeriod(charge.periodDays, billingFrequency, true);
  const last = periodCount(startDate, endDate, billingFrequency) - 1;
  return !rental.renewalCount && charge.periodIndex === last
    ? partialBetween(startDate, endDate, billingFrequency, true)
    : null;
}

const suffixOf = (partial: PartialPeriod | null): string => (partial ? `, ${usedLabel(partial)}` : '');

/**
 * ", 1 dia de 7" no nome da cobrança, para a locadora. Depois de "Usou só alguns dias" valem os dias
 * da resposta, porque `periodDays` continua dizendo os do período e o valor já é o dos usados.
 */
export function rentalUsedSuffix(
  rental: UsedDaysRental | null,
  charge: UsedDaysCharge & Partial<Pick<RentalChargeDto, 'amount' | 'resolution'>>,
): string {
  const answer = charge.kind === 'RENTAL_PERIOD' ? charge.resolution : null;
  if (rental && answer?.daysUsed) {
    // Na regra dos dias o preço do dia é o do período cheio; na antiga, o dos dias da cobrança.
    const step = STEP_DAYS[rental.billingFrequency];
    const of = rental.lastPeriodRule === 'USED_DAYS' ? step : (answer.periodDays ?? step);
    return suffixOf({ used: answer.daysUsed, of });
  }
  // A perda em cima dos dias usados: o valor é o reduzido, e a resposta que vale já não diz os dias.
  if (answer && charge.amount !== undefined && answer.originalAmountCents > charge.amount) return '';
  return suffixOf(rentalPartial(rental, charge));
}

/**
 * O mesmo para o MOTORISTA, a quem o servidor não manda a resposta: os dias só são ditos quando o
 * valor do período (as parcelas somadas, sem o desconto) é exatamente o deles. Na dúvida, nada: uma
 * renovação com outro valor também cai aqui.
 */
export function provenUsedSuffix(
  rental: (UsedDaysRental & Pick<RentalResponseDto, 'periodRate' | 'charges'>) | null,
  charge: UsedDaysCharge & Pick<RentalChargeDto, 'id' | 'amount'>,
): string {
  const partial = rentalPartial(rental, charge);
  if (!rental || !partial) return '';
  const siblings = (rental.charges ?? []).filter(
    (c) => c.id !== charge.id && c.kind === 'RENTAL_PERIOD' && c.periodIndex === charge.periodIndex,
  );
  const discount = rental.charges?.find((c) => c.id === charge.id)?.discountCents ?? 0;
  const cents = siblings.reduce((sum, c) => sum + c.amount + (c.discountCents ?? 0), charge.amount + discount);
  return cents === partialCents(rental.periodRate, partial) ? suffixOf(partial) : '';
}

/** Aluguel mais curto que um período: quantos dias e quanto custam. `null` = há período inteiro, ou não se sabe. */
export function daysOnlyPeriod(
  rent: readonly Pick<RentalChargeDto, 'amount' | 'periodDays' | 'status'>[],
  freq: RentalBillingFrequency,
): { days: number; cents: number } | null {
  if (!rent.length || rent.some((c) => !c.periodDays || c.periodDays >= STEP_DAYS[freq])) return null;
  const live = rent.filter((c) => c.status !== 'CANCELED');
  return {
    days: rent[0].periodDays ?? 0,
    cents: (live.length ? live : rent).reduce((sum, c) => sum + c.amount, 0),
  };
}
