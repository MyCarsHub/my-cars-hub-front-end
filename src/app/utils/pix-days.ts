import type { PeriodStatement } from '../types/owner-period.types';
import { fullDate } from './owners-view';

/** Os dias em que saiu Pix de um período: o do repasse e os das diferenças repassadas depois, sem repetir. */
export function pixDays(s: Pick<PeriodStatement, 'paidOn' | 'complement'>): readonly string[] {
  const days = [s.paidOn, ...(s.complement?.payments ?? []).map((p) => p.paidOn)]
    .filter((day): day is string => !!day)
    .map((day) => day.slice(0, 10));
  return [...new Set(days)].sort();
}

/** "29/12/2026 e 31/12/2026". */
export function pixDaysText(
  s: Pick<PeriodStatement, 'paidOn' | 'complement'>,
  format: (iso: string) => string = fullDate,
): string {
  const days = pixDays(s).map((day) => format(day));
  if (days.length < 2) return days[0] ?? '—';
  return `${days.slice(0, -1).join(', ')} e ${days[days.length - 1]}`;
}
