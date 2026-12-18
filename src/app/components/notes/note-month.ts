import { NoteCalendarDay, NoteKind } from '../../types/note.types';
import { KIND_ORDER, NOTE_DOT } from './note-paint';

/** O que um dia tem: pendentes de cada tipo, notas de cada tipo (abertas e feitas) e feitas. */
export interface DayKinds {
  readonly open: Readonly<Record<NoteKind, number>>;
  readonly all: Readonly<Record<NoteKind, number>>;
  readonly done: number;
}

/**
 * Tipos de cada dia, das contagens do `/notes/calendar` (`byKind`): o mês inteiro, não uma amostra.
 * Dia sem `byKind` (resposta antiga) fica de fora e ganha o ponto neutro.
 */
export function dayKinds(days: readonly NoteCalendarDay[]): Map<string, DayKinds> {
  const out = new Map<string, DayKinds>();
  for (const d of days) {
    const k = d.byKind;
    if (!k) continue;
    const open = { TASK: k.TASK?.open ?? 0, NOTE: k.NOTE?.open ?? 0, COMPLAINT: k.COMPLAINT?.open ?? 0 };
    const all = {
      TASK: open.TASK + (k.TASK?.done ?? 0),
      NOTE: open.NOTE + (k.NOTE?.done ?? 0),
      COMPLAINT: open.COMPLAINT + (k.COMPLAINT?.done ?? 0),
    };
    out.set(d.date, { open, all, done: d.done });
  }
  return out;
}

/**
 * Tipos presentes no dia, um ponto por tipo (padrão do Calendário do Dashboard), na ordem de
 * ação. Dia que o calendário conta sem os tipos (resposta antiga) vira `UNKNOWN`: um ponto neutro.
 */
export type DayDot = NoteKind | 'UNKNOWN';

export function dayDots(day: DayKinds | undefined, counted: boolean): DayDot[] {
  const kinds: DayDot[] = day ? KIND_ORDER.filter((k) => day.all[k] > 0) : [];
  return kinds.length === 0 && counted ? ['UNKNOWN'] : kinds;
}

/** Último dia (`yyyy-MM-dd`) de um mês `yyyy-MM`. */
export function lastDayOf(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

/** Notas de cada tipo do dia, com o filtro de situação (para os chips de tipo). */
export function countKinds(day: DayKinds | undefined, status: 'ALL' | 'OPEN' | 'DONE'): Record<'ALL' | NoteKind, number> {
  const of = (k: NoteKind): number => {
    if (!day) return 0;
    if (status === 'OPEN') return day.open[k];
    if (status === 'DONE') return day.all[k] - day.open[k];
    return day.all[k];
  };
  const out = { TASK: of('TASK'), NOTE: of('NOTE'), COMPLAINT: of('COMPLAINT') };
  return { ALL: out.TASK + out.NOTE + out.COMPLAINT, ...out };
}

/** Cor de cada ponto (classes por extenso para o Tailwind). */
export const DOT_CLASS: Record<DayDot, string> = { ...NOTE_DOT, UNKNOWN: 'bg-fg-subtle' };
