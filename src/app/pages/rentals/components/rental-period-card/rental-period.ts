import { RentalResponseDto } from '../../../../types/rental.types';
import { businessDayOf } from '../../charges-flex/charges-flex';
import { formatDate } from '../../rental-format';

const DAY_MS = 86_400_000;

/** Whole days between two civil dates (yyyy-MM-dd), in UTC: no clock and no time zone. */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round(
    (Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS,
  );
}

export interface RentalPeriodView {
  readonly start: string;
  readonly end: string;
  readonly totalDays: number;
  /** 0..100 of the period already gone; only what the dates say. */
  readonly pct: number;
  /** "75 de 98 dias, faltam 23", "Começa em 2 dias", "Ficou 75 de 98 dias". */
  readonly caption: string;
}

type PeriodSource = Pick<
  RentalResponseDto,
  'startDate' | 'endDate' | 'status' | 'completedAt' | 'canceledAt' | 'activatedAt'
>;

const days = (n: number): string => `${n} ${n === 1 ? 'dia' : 'dias'}`;

function reservedCaption(untilStart: number): string {
  if (untilStart > 0) return `Começa em ${days(untilStart)}`;
  return untilStart === 0 ? 'Começa hoje' : `Era para começar há ${days(-untilStart)}`;
}

/** Pure: the period of the rental as the card tells it on the day `today` (yyyy-MM-dd). */
export function rentalPeriod(rental: PeriodSource, today: string): RentalPeriodView {
  const totalDays = Math.max(1, daysBetween(rental.startDate, rental.endDate));
  const clamp = (n: number): number => Math.max(0, Math.min(totalDays, n));
  const base = { start: formatDate(rental.startDate), end: formatDate(rental.endDate), totalDays };
  const at = (used: number, caption: string): RentalPeriodView => ({
    ...base,
    pct: (used / totalDays) * 100,
    caption,
  });
  if (rental.status === 'RESERVED') {
    return at(0, reservedCaption(daysBetween(today, rental.startDate)));
  }
  const ended = rental.completedAt ?? rental.canceledAt;
  if (rental.status !== 'ACTIVE') {
    if (!rental.activatedAt || !ended) return at(0, 'O carro não saiu neste aluguel');
    // A civil date stays as it is; a moment becomes its day in Brasília, never the UTC one.
    const endedDay = ended.length === 10 ? ended : (businessDayOf(ended) ?? rental.endDate);
    const used = clamp(daysBetween(rental.startDate, endedDay));
    return at(used, `Ficou ${used} de ${days(totalDays)}`);
  }
  const used = clamp(daysBetween(rental.startDate, today));
  const left = daysBetween(today, rental.endDate);
  if (left < 0) return at(used, `O prazo passou há ${days(-left)}`);
  if (left === 0) return at(used, `${days(totalDays)}, termina hoje`);
  return at(used, `${used} de ${days(totalDays)}, ${left === 1 ? 'falta' : 'faltam'} ${left}`);
}
