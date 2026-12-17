import { NoteKind } from '../../types/note.types';

/**
 * Tinta das Anotações, só com tons que já existem na paleta (decisão do dono, 17/12/2026):
 * Tarefa no azul claro do aluguel (`rental-action-200`), Anotação no verde claro (`success-100`),
 * Reclamação no laranja suave da marca (`brand-soft`). Cartão pintado
 * leva texto escuro (`neutral-900`, acima de 12:1 nos três); a nota feita perde a tinta.
 *
 * Classes por extenso para o Tailwind achar no código.
 */
export const NOTE_PAINT: Record<NoteKind, string> = {
  TASK: 'bg-rental-action-200',
  NOTE: 'bg-success-100',
  COMPLAINT: 'bg-brand-soft',
};

/** A mesma tinta como variável, para o canto côncavo da aba (CSS puro). */
export const NOTE_PAINT_VAR: Record<NoteKind, string> = {
  TASK: 'var(--color-rental-action-200)',
  NOTE: 'var(--color-success-100)',
  COMPLAINT: 'var(--color-brand-soft)',
};

/**
 * Ponto do tipo no calendário e na faixa da semana, no padrão do Calendário do Dashboard
 * (bolinha `size-1.5`): o tom forte de cada cor, que aparece sobre a casa neutra. A reclamação usa
 * `brand-strong`, não o laranja do contorno de hoje, para não se confundir com ele.
 */
export const NOTE_DOT: Record<NoteKind, string> = {
  TASK: 'bg-rental-action-500',
  NOTE: 'bg-success-500',
  COMPLAINT: 'bg-brand-strong',
};

export const INK = 'text-neutral-900';
export const INK_SOFT = 'text-neutral-700';

/** Ordem dos pontos e de desempate: o que pede ação primeiro. */
export const KIND_ORDER: readonly NoteKind[] = ['COMPLAINT', 'TASK', 'NOTE'];
