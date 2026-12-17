import { Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { NoteDto, NoteStatus } from '../../types/note.types';
import { NoteListState } from './note-list-state';
import { noteFixture } from './notes.testing';

describe('NoteListState.toggle — concluir só tarefa e reclamação', () => {
  it('tarefa vira feita na hora e fica com a resposta do servidor', () => {
    const reply = new Subject<NoteDto>();
    const patch = vi.fn((_id: string, _s: NoteStatus) => reply.asObservable());
    const state = new NoteListState(patch);
    const task = noteFixture({ kind: 'TASK' });
    state.items.set([task]);

    expect(state.toggle(task)).toBe(true);
    expect(patch).toHaveBeenCalledWith('n1', 'DONE');
    expect(state.items()[0].status).toBe('DONE');
    expect(state.busy().has('n1')).toBe(true);

    reply.next({ ...task, status: 'DONE', doneAt: '2026-12-16T14:32:00Z' });
    expect(state.items()[0].doneAt).toBe('2026-12-16T14:32:00Z');
    expect(state.busy().has('n1')).toBe(false);
  });

  it('reclamação feita reabre (DONE → OPEN)', () => {
    const patch = vi.fn((_id: string, _s: NoteStatus) => new Subject<NoteDto>());
    const state = new NoteListState(patch);
    const complaint = noteFixture({ kind: 'COMPLAINT', status: 'DONE' });
    state.items.set([complaint]);
    state.toggle(complaint);
    expect(state.items()[0].status).toBe('OPEN');
    expect(patch).toHaveBeenCalledWith('n1', 'OPEN');
  });

  it('anotação não conclui: nem muda nem chama o servidor', () => {
    const patch = vi.fn(() => new Subject<NoteDto>());
    const state = new NoteListState(patch);
    const note = noteFixture({ kind: 'NOTE' });
    state.items.set([note]);
    expect(state.toggle(note)).toBe(false);
    expect(patch).not.toHaveBeenCalled();
    expect(state.items()[0].status).toBe('OPEN');
  });

  it('falha desfaz e avisa quem chamou', () => {
    const state = new NoteListState(() => throwError(() => new Error('offline')));
    const task = noteFixture();
    state.items.set([task]);
    const onError = vi.fn();
    state.toggle(task, undefined, onError);
    expect(state.items()[0].status).toBe('OPEN');
    expect(onError).toHaveBeenCalled();
    expect(state.busy().size).toBe(0);
  });

  it('dois toques seguidos não mandam dois pedidos', () => {
    const patch = vi.fn(() => new Subject<NoteDto>());
    const state = new NoteListState(patch);
    const task = noteFixture();
    state.items.set([task]);
    state.toggle(task);
    state.toggle(state.items()[0]);
    expect(patch).toHaveBeenCalledTimes(1);
  });
});
