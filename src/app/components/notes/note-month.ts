import { NoteDto, NoteKind } from '../../types/note.types';
import { KIND_ORDER } from './note-paint';

/** O que um dia tem, por tipo: pendentes de cada tipo e o total de feitas. */
export interface DayKinds {
  readonly open: Readonly<Record<NoteKind, number>>;
  readonly done: number;
}

/** Um quadradinho da faixa da semana: o tipo de uma pendente, ou `DONE`. */
export type DaySquare = NoteKind | 'DONE';

const MAX_SQUARES = 4;

/**
 * Agrupa as notas do mês por dia de vencimento. É a amostra que pinta o calendário e os
 * quadradinhos da semana: o `/notes/calendar` só conta pendentes e feitas, sem o tipo.
 */
export function groupByDay(notes: readonly NoteDto[]): Map<string, DayKinds> {
  const out = new Map<string, { open: Record<NoteKind, number>; done: number }>();
  for (const n of notes) {
    if (!n.dueDate) continue;
    let day = out.get(n.dueDate);
    if (!day) {
      day = { open: { TASK: 0, NOTE: 0, COMPLAINT: 0 }, done: 0 };
      out.set(n.dueDate, day);
    }
    if (n.status === 'DONE') day.done++;
    else day.open[n.kind]++;
  }
  return out;
}

/** Tipo que mais aparece entre as pendentes do dia; empate fica com o que pede ação primeiro. */
export function dominantKind(day: DayKinds | undefined): NoteKind | null {
  if (!day) return null;
  let best: NoteKind | null = null;
  for (const k of KIND_ORDER) {
    if (day.open[k] > 0 && (best === null || day.open[k] > day.open[best])) best = k;
  }
  return best;
}

/** Até quatro quadradinhos: um por pendente (os tipos na ordem de ação), depois as feitas. */
export function daySquares(day: DayKinds | undefined): DaySquare[] {
  if (!day) return [];
  const out: DaySquare[] = [];
  for (const k of KIND_ORDER) for (let i = 0; i < day.open[k]; i++) out.push(k);
  for (let i = 0; i < day.done; i++) out.push('DONE');
  return out.slice(0, MAX_SQUARES);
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
