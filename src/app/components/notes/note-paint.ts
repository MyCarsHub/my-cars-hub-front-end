import { NoteKind } from '../../types/note.types';

/**
 * Tinta das Anotações (canvas AnotCel/AnotDesk). Cada tipo é um cartão pintado em forma de
 * pasta, com texto escuro por cima (a regra "card colorido é pintado"); a nota feita perde a
 * tinta e vira superfície neutra com o título riscado. O laranja da marca fica só no "+", na
 * pílula do dia e no filtro ativo. Os tons vivem em `styles.css` (`--color-note-*`).
 *
 * Classes por extenso para o Tailwind achar no código.
 */
export const NOTE_PAINT: Record<NoteKind, string> = {
  TASK: 'bg-note-task',
  NOTE: 'bg-note-note',
  COMPLAINT: 'bg-note-complaint',
};

export const INK = 'text-note-ink';

/** Ordem de desempate quando dois tipos empatam num dia: o que pede ação primeiro. */
export const KIND_ORDER: readonly NoteKind[] = ['COMPLAINT', 'TASK', 'NOTE'];
