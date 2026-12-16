import type { FilterChipOption } from '../../../components/filter-chip-group/filter-chip-group';
import type {
  FineLookupFrequency,
  FineLookupSettings,
} from '../../../types/fine-lookup-settings.types';
import { dayMonth } from './fine-lookup-usage-copy';

/**
 * "Quando" da busca automática (canvas "Multas e Assinatura", linha "Frequência e Buscar
 * agora (14/12)", pranchas 30, 31 e 36): o dia do mês do mensal e o dia da semana do quinzenal
 * e do semanal. Dia da semana no padrão ISO do backend: 1 = segunda … 7 = domingo.
 */

export const MAX_DAY_OF_MONTH = 28;

export const DAYS_OF_MONTH: readonly number[] = Array.from(
  { length: MAX_DAY_OF_MONTH },
  (_, i) => i + 1,
);

const WEEKDAY_NAME: Record<number, string> = {
  1: 'segunda',
  2: 'terça',
  3: 'quarta',
  4: 'quinta',
  5: 'sexta',
  6: 'sábado',
  7: 'domingo',
};

export const WEEKDAY_OPTIONS: readonly FilterChipOption<number>[] = [1, 2, 3, 4, 5, 6, 7].map(
  (value) => ({ value, label: WEEKDAY_NAME[value] }),
);

/** Sábado e domingo são masculinos: "todo sábado", "no domingo". */
function masculine(weekday: number): boolean {
  return weekday >= 6;
}

export function weekdayName(weekday: number): string {
  return WEEKDAY_NAME[weekday] ?? WEEKDAY_NAME[1];
}

/** "A cada duas semanas, na segunda" / "…, no sábado". */
export function biweeklyLabel(weekday: number): string {
  return `A cada duas semanas, ${masculine(weekday) ? 'no' : 'na'} ${weekdayName(weekday)}`;
}

/** "Toda segunda" / "Todo sábado". */
export function weeklyLabel(weekday: number): string {
  return `${masculine(weekday) ? 'Todo' : 'Toda'} ${weekdayName(weekday)}`;
}

/** Dia ISO (1 = segunda) de um `yyyy-MM-dd`; `null` se a data não serve. */
export function isoWeekday(date: string | null | undefined): number | null {
  const parsed = parseDate(date);
  if (!parsed) return null;
  return ((parsed.getUTCDay() + 6) % 7) + 1;
}

/** `yyyy-MM-dd` + n dias, sem fuso (a data do servidor já é de Brasília). */
export function addDays(date: string, days: number): string | null {
  const parsed = parseDate(date);
  if (!parsed) return null;
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function parseDate(date: string | null | undefined): Date | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) return null;
  const parsed = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * A seleção que a folha mostra quando o servidor ainda não tem o campo (`null`): o dia e o
 * dia da semana da próxima busca, que é o que o job já faz; sem ela, dia 1 e segunda. Salvar
 * manda essa seleção.
 */
export function scheduleDefaults(settings: FineLookupSettings): { day: number; weekday: number } {
  const next = settings.nextRunDate ?? null;
  const nextDay = next ? Number(next.slice(8, 10)) : NaN;
  const day =
    settings.dayOfMonth ??
    (Number.isInteger(nextDay) && nextDay >= 1 && nextDay <= MAX_DAY_OF_MONTH ? nextDay : 1);
  const weekday = settings.weekday ?? isoWeekday(next) ?? 1;
  return { day, weekday };
}

/** O PUT leva só o campo que a frequência pede; o outro vai `null`. */
export function schedulePayload(
  frequency: FineLookupFrequency | 'NONE',
  day: number,
  weekday: number,
): { dayOfMonth: number | null; weekday: number | null } {
  if (frequency === 'NONE') return { dayOfMonth: null, weekday: null };
  return frequency === 'MONTHLY'
    ? { dayOfMonth: day, weekday: null }
    : { dayOfMonth: null, weekday };
}

const CHANGE_NOTE: Record<FineLookupFrequency, string> = {
  MONTHLY: 'A mudança vale a partir do mês que vem.',
  BIWEEKLY: 'A mudança vale a partir da próxima quinzena.',
  WEEKLY: 'A mudança vale a partir da semana que vem.',
};

/**
 * A dica embaixo do "quando". Com a escolha gravada, a próxima data do servidor; mudou o
 * dia ou a frequência, a data gravada não vale mais para a escolha nova: diz quando a mudança
 * passa a valer (decisão do dono, 14/12).
 */
export function scheduleHint(
  frequency: FineLookupFrequency,
  nextRunDate: string | null,
  changed: boolean,
): string {
  const base =
    frequency === 'MONTHLY'
      ? 'Vai até o dia 28, que existe em todo mês. A busca sai de madrugada.'
      : frequency === 'BIWEEKLY'
        ? 'Uma semana sim, outra não.'
        : '';
  const tail = changed ? CHANGE_NOTE[frequency] : nextText(frequency, nextRunDate);
  return [base, tail].filter((part) => part.length > 0).join(' ');
}

function nextText(frequency: FineLookupFrequency, nextRunDate: string | null): string {
  if (!nextRunDate) return '';
  if (frequency === 'BIWEEKLY') {
    const after = addDays(nextRunDate, 14);
    return after
      ? `Próximas: ${dayMonth(nextRunDate)} e ${dayMonth(after)}.`
      : `Próxima: ${dayMonth(nextRunDate)}.`;
  }
  return `Próxima: ${dayMonth(nextRunDate)}.`;
}

/**
 * Nome do plano no cartão: "Mensal, todo dia 2" / "Quinzenal, segunda sim, segunda não" /
 * "Semanal, toda segunda". Vale a frequência que o job aplica; o "quando" só entra quando é
 * dela (paga gravada e apagada cai no mensal, sem dia gravado).
 */
export function scheduleName(settings: FineLookupSettings): string {
  const f = settings.effectiveFrequency;
  if (f === 'NONE') return 'Sem busca automática';
  const own = f === settings.frequency;
  const day = own ? (settings.dayOfMonth ?? null) : null;
  const weekday = own ? (settings.weekday ?? null) : null;
  if (f === 'MONTHLY') return day ? `Mensal, todo dia ${day}` : 'Mensal';
  if (f === 'BIWEEKLY') {
    return weekday
      ? `Quinzenal, ${weekdayName(weekday)} sim, ${weekdayName(weekday)} não`
      : 'Quinzenal';
  }
  return weekday ? `Semanal, ${weeklyLabel(weekday).toLowerCase()}` : 'Semanal';
}
