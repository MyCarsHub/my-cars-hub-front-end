import { RentalBillingFrequency } from '../../../types/rental.types';
import { MIN_GATEWAY_CENTS, addDaysIso, isIsoDay } from '../charges-flex/charges-flex';

/**
 * As contas puras do aluguel (sem Angular, sem IO): períodos, vencimentos e mínimos.
 *
 * Espelham o backend (`RentalPeriodPlanner`): fim exclusivo, período de 1/7/30 dias, o período k
 * vence na 1ª cobrança + k períodos e mês = 30 dias.
 */

export const STEP_DAYS: Readonly<Record<RentalBillingFrequency, number>> = {
  DAILY: 1,
  WEEKLY: 7,
  MONTHLY: 30,
};

/** Juros de mora: o dono decidiu o teto de 11% ao mês. */
export const INTEREST_MAX_PERCENT = 11;

/** Dias cobrados com fim exclusivo; piso de 1 (`billableDays` do backend). 0 = datas incoerentes. */
export function billableDays(start: string | null, end: string | null): number {
  if (!isIsoDay(start) || !isIsoDay(end) || end < start) return 0;
  const diff = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
  return Math.max(1, diff);
}

export function periodCount(start: string | null, end: string | null, freq: RentalBillingFrequency): number {
  const days = billableDays(start, end);
  return days === 0 ? 0 : Math.max(1, Math.ceil(days / STEP_DAYS[freq]));
}

/** Vencimento do período `index` (0-based): a 1ª cobrança + `index` períodos. */
export function periodDue(firstDue: string, index: number, freq: RentalBillingFrequency): string {
  return addDaysIso(firstDue, index * STEP_DAYS[freq]);
}

export interface WizardCharge {
  kind: 'RENTAL_PERIOD' | 'CAUCAO';
  /** Período 0-based (caução = 0). */
  index: number;
  dueDate: string;
  amountCents: number;
  instalmentIndex: number;
  instalmentCount: number;
}

/** A caução vence em max(início, 1ª cobrança) — mesma regra do `RentalChargePlanner`. */
export function caucaoDue(startDate: string, firstDue: string): string {
  return firstDue > startDate ? firstDue : startDate;
}

/** Mínimo por cobrança: R$ 5,00 quando vai por Pix, 1 centavo quando é só anotada. */
export function minChargeCents(automatic: boolean): number {
  return automatic ? MIN_GATEWAY_CENTS : 1;
}
