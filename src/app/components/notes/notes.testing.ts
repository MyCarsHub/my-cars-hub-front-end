import { NoteDto } from '../../types/note.types';

/** Nota de teste: tarefa aberta de hoje, sem vínculo. */
export function noteFixture(over: Partial<NoteDto> = {}): NoteDto {
  return {
    id: 'n1',
    authorUserId: 'u1',
    authorName: 'Lorran Souza',
    kind: 'TASK',
    status: 'OPEN',
    title: 'Trocar pneu',
    body: null,
    dueDate: '2026-12-16',
    linkType: null,
    linkId: null,
    createdAt: '2026-12-16T12:00:00Z',
    modifiedAt: '2026-12-16T12:00:00Z',
    doneAt: null,
    doneByUserId: null,
    ...over,
  };
}
