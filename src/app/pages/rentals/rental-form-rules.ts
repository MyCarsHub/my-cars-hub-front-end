import { AbstractControl, ValidationErrors } from '@angular/forms';

import { RentalBillingFrequency } from '../../types/rental.types';

/** As regras puras do formulário do aluguel: datas por dia, os validadores e a multa em %. */

/** Unidade do período na ajuda da 1ª cobrança ("a cada dia / semana / mês"). */
export const FIRST_PAYMENT_PERIOD_UNIT: Record<RentalBillingFrequency, string> = {
  DAILY: 'dia',
  WEEKLY: 'semana',
  MONTHLY: 'mês',
};

/**
 * A 1ª cobrança não pode vencer depois do fim do aluguel — nenhum período chegaria
 * a ser cobrado. Compara DIA com DIA (strings `yyyy-MM-dd`, sem fuso). Sem uma das
 * duas datas não há o que comparar: quem acusa o vazio é o `required`.
 */
export function firstPaymentNotAfterEndValidator(control: AbstractControl): ValidationErrors | null {
  const first = asDay(control.value);
  const end = asDay(control.parent?.get('endDate')?.value);
  if (!first || !end) return null;
  return first > end ? { firstPaymentAfterEnd: true } : null;
}

export function endAfterStartValidator(group: AbstractControl): ValidationErrors | null {
  const start = group.get('startDate')?.value as string;
  const end = group.get('endDate')?.value as string;
  if (!start || !end) return null;
  if (end < start) return { endBeforeStart: true };
  return null;
}

/**
 * Espelha a regra do backend: `pickupDate` tem que cair dentro do período do
 * aluguel. Fica no grupo (e não no controle) porque depende de três controles;
 * qualquer `setValue`/`patchValue` em um deles reexecuta o grupo, então a
 * restauração do rascunho — que aplica controle a controle — também é coberta.
 */
export function pickupWithinPeriodValidator(group: AbstractControl): ValidationErrors | null {
  const start = group.get('startDate')?.value as unknown;
  const end = group.get('endDate')?.value as unknown;
  const pickup = group.get('pickupDate')?.value as unknown;
  return isPickupOutsidePeriod(start, end, pickup) ? { pickupOutsidePeriod: true } : null;
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** `yyyy-MM-dd` normalizado, ou `null` se o valor não for uma data utilizável. */
export function asDay(value: unknown): string | null {
  if (typeof value !== 'string' || value.length < 10) return null;
  const day = value.slice(0, 10);
  return DAY_PATTERN.test(day) ? day : null;
}

/**
 * Data que existe no calendário, e não só no formato: `DAY_PATTERN` aprova
 * `2026-13-45`, que o backend rejeitaria com 400 no parse. Comparação em UTC
 * pra não deixar o fuso deslocar o dia no round-trip.
 */
export function isRealDay(day: string): boolean {
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

/** `dd/MM/yyyy` a partir de `yyyy-MM-dd` — sem `Date`, sem surpresa de fuso. */
export function toBrDate(value: unknown): string | null {
  const day = asDay(value);
  if (!day) return null;
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

/**
 * Comparação por DIA (a hora da retirada é livre) e INCLUSIVA nas duas pontas:
 * retirada no primeiro e no último dia do período é válida. Cada ponta só
 * restringe se estiver preenchida — período em branco não inventa limite.
 */
export function isPickupOutsidePeriod(start: unknown, end: unknown, pickup: unknown): boolean {
  const pickupDay = asDay(pickup);
  if (!pickupDay) return false;
  const startDay = asDay(start);
  if (startDay && pickupDay < startDay) return true;
  const endDay = asDay(end);
  return !!endDay && pickupDay > endDay;
}

/**
 * V29 helpers para multa de atraso, agora SÓ do modo percentual.
 * PERCENT no BD é basis-points (200 = 2%); no form pede-se percentagem (2 = 2%).
 * O modo FIXED deixou de passar por aqui: ele é dinheiro mascarado e converte
 * pelo mesmo caminho dos outros campos de valor (`ptBrMoneyCents` /
 * `formatPtBrMoney`), sem multiplicação própria.
 */
export function percentToBasisPoints(input: number): number {
  if (!Number.isFinite(input) || input <= 0) return 0;
  return Math.round(input * 100); // 2 → 200
}

export function basisPointsToPercent(stored: number | null): number {
  if (stored == null || stored === 0) return 0;
  return stored / 100; // 200 → 2
}
