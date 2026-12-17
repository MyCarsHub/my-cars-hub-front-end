/** Anotações (`/v1/notes`): tarefa, anotação ou reclamação, com vínculo opcional e histórico. */

export type NoteKind = 'NOTE' | 'TASK' | 'COMPLAINT';
export type NoteStatus = 'OPEN' | 'DONE';
export type NoteLinkType = 'VEHICLE' | 'RENTAL' | 'INSPECTION' | 'DRIVER' | 'OWNER';
export type NoteDateField = 'DUE' | 'CREATED';
export type NoteEventType = 'CREATED' | 'EDITED' | 'STATUS_CHANGED' | 'ARCHIVED';
export type NoteField = 'TITLE' | 'BODY' | 'KIND' | 'DUE_DATE' | 'LINK' | 'STATUS';

export interface NoteDto {
  readonly id: string;
  readonly authorUserId: string | null;
  readonly authorName: string | null;
  readonly kind: NoteKind;
  readonly status: NoteStatus;
  readonly title: string;
  readonly body: string | null;
  /** `yyyy-MM-dd`; `null` = sem dia. */
  readonly dueDate: string | null;
  readonly linkType: NoteLinkType | null;
  readonly linkId: string | null;
  /** Placa, nome, "ABC1D23 · Maria" — do servidor; `null` em resposta antiga ou sem vínculo. */
  readonly linkLabel?: string | null;
  readonly createdAt: string;
  readonly modifiedAt: string | null;
  readonly doneAt: string | null;
  readonly doneByUserId: string | null;
}

export interface NoteEventDto {
  readonly id: string;
  readonly noteId: string;
  readonly eventType: NoteEventType;
  readonly field: NoteField | null;
  readonly oldValue: string | null;
  readonly newValue: string | null;
  readonly actorUserId: string | null;
  readonly actorName: string | null;
  readonly createdAt: string;
}

export interface NoteCalendarDay {
  /** `yyyy-MM-dd`. */
  readonly date: string;
  readonly open: number;
  readonly done: number;
}

/** Corpo do POST e do PUT. `modifiedAt` só no PUT: o que foi carregado, para o 409 de edição velha. */
export interface NoteRequest {
  readonly title: string;
  readonly body: string | null;
  readonly kind: NoteKind;
  readonly dueDate: string | null;
  readonly linkType: NoteLinkType | null;
  readonly linkId: string | null;
  readonly modifiedAt?: string | null;
}

export interface NoteFilters {
  readonly dateField?: NoteDateField;
  readonly from?: string | null;
  readonly to?: string | null;
  readonly status?: NoteStatus | null;
  readonly kind?: NoteKind | null;
  readonly linkType?: NoteLinkType | null;
  readonly linkId?: string | null;
  readonly q?: string | null;
  readonly page?: number;
  readonly size?: number;
}

/** Limites do servidor. */
export const NOTE_PAGE_MAX = 100;
export const NOTE_SEARCH_MAX = 120;
export const NOTE_TITLE_MAX = 200;
export const NOTE_BODY_MAX = 10000;

export const NOTE_KIND_LABEL: Record<NoteKind, string> = {
  NOTE: 'Anotação',
  TASK: 'Tarefa',
  COMPLAINT: 'Reclamação',
};

export const NOTE_LINK_LABEL: Record<NoteLinkType, string> = {
  VEHICLE: 'Veículo',
  RENTAL: 'Aluguel',
  INSPECTION: 'Vistoria',
  DRIVER: 'Motorista',
  OWNER: 'Proprietário',
};

/** Rota de detalhe de cada vínculo. */
export const NOTE_LINK_ROUTE: Record<NoteLinkType, string> = {
  VEHICLE: '/veiculos',
  RENTAL: '/alugueis',
  INSPECTION: '/vistorias',
  DRIVER: '/motoristas',
  OWNER: '/proprietarios',
};

/** Só tarefa e reclamação ficam "feitas"; anotação é registro. */
export function isCheckable(kind: NoteKind): boolean {
  return kind === 'TASK' || kind === 'COMPLAINT';
}
