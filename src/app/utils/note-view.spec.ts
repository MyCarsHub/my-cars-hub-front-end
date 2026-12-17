import { describe, expect, it } from 'vitest';

import { NoteEventDto } from '../types/note.types';
import { timelineItem } from './note-view';

function event(over: Partial<NoteEventDto>): NoteEventDto {
  return {
    id: 'e1',
    noteId: 'n1',
    eventType: 'CREATED',
    field: null,
    oldValue: null,
    newValue: null,
    actorUserId: 'u1',
    actorName: 'Lorran Souza',
    createdAt: '2026-12-16T15:00:00Z',
    ...over,
  };
}

const labelOf = () => '';

describe('timelineItem', () => {
  it('resolver mostra a conclusão; reabrir mostra a que saiu', () => {
    const resolved = timelineItem(event({ eventType: 'RESOLVED', field: 'RESOLUTION', newValue: 'Peça trocada' }), labelOf);
    expect(resolved.text).toBe('Lorran concluiu a nota');
    expect(resolved.quoteLabel).toBe('Como foi resolvido');
    expect(resolved.quote).toBe('Peça trocada');
    expect(resolved.tone).toBe('done');
    const reopened = timelineItem(event({ eventType: 'REOPENED', field: 'RESOLUTION', oldValue: 'Peça trocada' }), labelOf);
    expect(reopened.text).toBe('Lorran reabriu a nota');
    expect(reopened.quoteLabel).toBe('Conclusão anterior');
    expect(reopened.quote).toBe('Peça trocada');
  });

  it('arquivar, desarquivar e prioridade', () => {
    expect(timelineItem(event({ eventType: 'ARCHIVED' }), labelOf).text).toBe('Lorran arquivou a nota');
    expect(timelineItem(event({ eventType: 'UNARCHIVED' }), labelOf).text).toBe('Lorran desarquivou a nota');
    expect(timelineItem(event({ eventType: 'PRIORITY_CHANGED', newValue: 'HIGH' }), labelOf).text).toBe('Lorran priorizou a nota');
    expect(timelineItem(event({ eventType: 'PRIORITY_CHANGED', newValue: 'NORMAL' }), labelOf).text).toBe('Lorran tirou a prioridade');
  });
});
