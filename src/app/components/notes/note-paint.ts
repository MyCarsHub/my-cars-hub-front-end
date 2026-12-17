import { NoteKind } from '../../types/note.types';

/**
 * Tinta das Anotações. Cada tipo é um cartão pintado (cor sólida, texto escuro por cima: a regra
 * "card colorido é pintado"); o laranja da marca fica só para destaque e para o botão de criar.
 *
 * Os tons vivem longe do laranja no círculo de cores (céu, lavanda, rosa) e todos são claros:
 * `neutral-950` por cima passa de 12:1. Âmbar e verde são de situação, não de tipo: âmbar é
 * "tem pendente", verde é "tudo feito" (contadores e dias do calendário).
 *
 * Classes por extenso para o Tailwind achar no código.
 */
export const NOTE_PAINT: Record<NoteKind, string> = {
  TASK: 'bg-sky-200',
  NOTE: 'bg-violet-200',
  COMPLAINT: 'bg-pink-300',
};

/** Ponto do tipo no cartão já feito (que perde a tinta). */
export const NOTE_DOT: Record<NoteKind, string> = {
  TASK: 'bg-sky-300',
  NOTE: 'bg-violet-300',
  COMPLAINT: 'bg-pink-400',
};

export const PENDING_PAINT = 'bg-amber-200';
export const DONE_PAINT = 'bg-emerald-300';
export const INK = 'text-neutral-950';
