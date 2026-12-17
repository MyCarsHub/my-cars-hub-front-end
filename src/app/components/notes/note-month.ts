import { NoteDto, NoteKind } from '../../types/note.types';
import { KIND_ORDER, NOTE_DOT } from './note-paint';

/** O que um dia tem: pendentes de cada tipo, notas de cada tipo (abertas e feitas) e feitas. */
export interface DayKinds {
  readonly open: Readonly<Record<NoteKind, number>>;
  readonly all: Readonly<Record<NoteKind, number>>;
  readonly done: number;
}

/**
 * Agrupa as notas do mês por dia de vencimento. É a amostra que pinta o calendário e os
 * quadradinhos da semana: o `/notes/calendar` só conta pendentes e feitas, sem o tipo.
 */
export function groupByDay(notes: readonly NoteDto[]): Map<string, DayKinds> {
  const out = new Map<string, { open: Record<NoteKind, number>; all: Record<NoteKind, number>; done: number }>();
  for (const n of notes) {
    if (!n.dueDate) continue;
    let day = out.get(n.dueDate);
    if (!day) {
      day = { open: { TASK: 0, NOTE: 0, COMPLAINT: 0 }, all: { TASK: 0, NOTE: 0, COMPLAINT: 0 }, done: 0 };
      out.set(n.dueDate, day);
    }
    day.all[n.kind]++;
    if (n.status === 'DONE') day.done++;
    else day.open[n.kind]++;
  }
  return out;
}

/**
 * Tipos presentes no dia, um ponto por tipo (padrão do Calendário do Dashboard), na ordem de
 * ação. Dia que o calendário conta mas a amostra não trouxe vira `UNKNOWN`: um ponto neutro.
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

/** Quantas notas de cada tipo um conjunto tem (para os chips de tipo). */
export function countByKind(notes: readonly NoteDto[]): Record<'ALL' | NoteKind, number> {
  const out = { ALL: notes.length, TASK: 0, NOTE: 0, COMPLAINT: 0 };
  for (const n of notes) out[n.kind]++;
  return out;
}

/** Cor de cada ponto (classes por extenso para o Tailwind). */
export const DOT_CLASS: Record<DayDot, string> = { ...NOTE_DOT, UNKNOWN: 'bg-fg-subtle' };
