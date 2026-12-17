import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NoteDto } from '../../types/note.types';
import { NoteActions, NoteActionsApi, UNDO_MS } from './note-actions';
import { NoteListState } from './note-list-state';
import { MovePlan, planMove } from './note-move';
import { noteFixture } from './notes.testing';

/** `b` para cima de `a`: o plano existe por construção. */
function bAboveA(a: NoteDto, b: NoteDto): MovePlan {
  const plan = planMove([a, b], 'b', { kind: 'card', id: 'a', place: 'before' });
  if (!plan) throw new Error('plano esperado');
  return plan;
}

describe('NoteActions', () => {
  let calls: string[];
  let api: NoteActionsApi;
  let list: NoteListState;
  let actions: NoteActions;
  let hooks: { changed: number; reload: number; total: number; failed: string[]; info: string[]; open: number; begun: number };

  const a = noteFixture({ id: 'a' });
  const b = noteFixture({ id: 'b', kind: 'COMPLAINT' });

  function answer(note: NoteDto): Observable<NoteDto> {
    return of(note);
  }

  beforeEach(() => {
    calls = [];
    hooks = { changed: 0, reload: 0, total: 2, failed: [], info: [], open: 0, begun: 0 };
    api = {
      reopen: vi.fn((id: string) => (calls.push(`reopen ${id}`), answer(noteFixture({ id })))),
      archiveNote: vi.fn((id: string) => (calls.push(`archive ${id}`), answer(noteFixture({ id, archivedAt: 'x' })))),
      unarchive: vi.fn((id: string) => (calls.push(`unarchive ${id}`), answer(noteFixture({ id })))),
      setPriority: vi.fn((id: string, p) => (calls.push(`priority ${id} ${p}`), answer(noteFixture({ id, priority: p })))),
      move: vi.fn((id: string, body) => (calls.push(`move ${id} ${body.beforeId}>${body.afterId}`), answer(noteFixture({ id })))),
    };
    list = new NoteListState(() => of(a));
    list.items.set([a, b]);
    actions = new NoteActions(api, list, {
      changed: () => hooks.changed++,
      reload: () => hooks.reload++,
      total: (d) => (hooks.total += d),
      fail: (_err, fallback) => hooks.failed.push(fallback),
      info: (m) => hooks.info.push(m),
      begin: () => (hooks.open++, hooks.begun++),
      settle: () => hooks.open--,
    });
  });

  afterEach(() => vi.useRealTimers());

  it('resolver: o cartão vira resolvido e o "Desfazer" reabre', () => {
    const saved = noteFixture({ id: 'b', kind: 'COMPLAINT', status: 'DONE', resolution: 'Trocou o compressor' });
    actions.resolved({ before: b, saved, archived: false });
    expect(list.items()[1]).toEqual(saved);
    expect(actions.undo()?.message).toBe('Reclamação resolvida');
    actions.runUndo();
    expect(calls).toEqual(['reopen b']);
    expect(list.items()[1].status).toBe('OPEN');
    expect(actions.undo()).toBeNull();
  });

  it('resolver e arquivar: sai da lista; desfazer desarquiva e reabre, e a lista volta do servidor', () => {
    const saved = noteFixture({ id: 'a', status: 'DONE', resolution: 'ok', archivedAt: 'x' });
    actions.resolved({ before: a, saved, archived: true });
    expect(list.items().map((n) => n.id)).toEqual(['b']);
    expect(hooks.total).toBe(1);
    expect(actions.undo()?.message).toBe('Tarefa resolvida e arquivada');
    actions.runUndo();
    expect(calls).toEqual(['unarchive a', 'reopen a']);
    expect(hooks.reload).toBe(1);
  });

  it('toda mudança abre e fecha a janela da lista em voo, com sucesso ou falha', () => {
    const pending = new Subject<NoteDto>();
    api.move = () => pending;
    actions.move(b, bAboveA(a, b));
    expect(hooks.open).toBe(1);
    pending.error(new HttpErrorResponse({ status: 500 }));
    expect(hooks.open).toBe(0);
    actions.archive(a);
    actions.runUndo();
    actions.setPriority(b, 'HIGH');
    actions.resolved({ before: b, saved: noteFixture({ id: 'b', status: 'DONE', resolution: 'ok' }), archived: false });
    expect(hooks.begun).toBe(5);
    expect(hooks.open).toBe(0);
  });

  it('o "Desfazer" some sozinho depois do tempo', () => {
    vi.useFakeTimers();
    actions.archive(a);
    expect(actions.undo()).not.toBeNull();
    vi.advanceTimersByTime(UNDO_MS);
    expect(actions.undo()).toBeNull();
  });

  it('arquivar: sai na hora; desfazer desarquiva e recarrega', () => {
    actions.archive(a);
    expect(list.items().map((n) => n.id)).toEqual(['b']);
    expect(calls).toEqual(['archive a']);
    expect(hooks.changed).toBe(1);
    actions.runUndo();
    expect(calls).toEqual(['archive a', 'unarchive a']);
    expect(hooks.reload).toBe(1);
  });

  it('arquivar que falha devolve o cartão e avisa', () => {
    api.archiveNote = () => throwError(() => new HttpErrorResponse({ status: 500 }));
    actions.archive(a);
    expect(list.items().map((n) => n.id)).toEqual(['a', 'b']);
    expect(hooks.total).toBe(2);
    expect(hooks.failed).toEqual(['Não foi possível arquivar a nota.']);
    expect(actions.undo()).toBeNull();
  });

  it('desarquivar (lista de arquivadas): sai da lista; desfazer arquiva de novo', () => {
    actions.unarchive(b);
    expect(list.items().map((n) => n.id)).toEqual(['a']);
    expect(actions.undo()?.message).toBe('Anotação desarquivada');
    actions.runUndo();
    expect(calls).toEqual(['unarchive b', 'archive b']);
  });

  it('reabrir pelo menu troca a nota pela do servidor', () => {
    list.items.set([noteFixture({ id: 'a', status: 'DONE', resolution: 'ok' })]);
    actions.reopen(list.items()[0]);
    expect(calls).toEqual(['reopen a']);
    expect(list.items()[0].status).toBe('OPEN');
    expect(list.busy().size).toBe(0);
  });

  it('prioridade: muda na hora e a lista volta na ordem do servidor', () => {
    const pending = new Subject<NoteDto>();
    api.setPriority = (id, p) => (calls.push(`priority ${id} ${p}`), pending);
    actions.setPriority(a, 'HIGH');
    expect(list.items()[0].priority).toBe('HIGH');
    expect(list.busy().has('a')).toBe(true);
    pending.next(noteFixture({ id: 'a', priority: 'HIGH' }));
    expect(calls).toEqual(['priority a HIGH']);
    expect(hooks.reload).toBe(1);
  });

  it('mover: a ordem nova na hora, com os vizinhos certos', () => {
    actions.move(b, bAboveA(a, b));
    expect(list.items().map((n) => n.id)).toEqual(['b', 'a']);
    expect(calls).toEqual(['move b null>a']);
  });

  it('mover com 409 (vizinhos velhos): recarrega a lista, sem erro vermelho', () => {
    api.move = () => throwError(() => new HttpErrorResponse({ status: 409 }));
    actions.move(b, bAboveA(a, b));
    expect(hooks.reload).toBe(1);
    expect(hooks.failed).toEqual([]);
    expect(hooks.info).toHaveLength(1);
  });

  it('mover com outra falha devolve a ordem antiga', () => {
    api.move = () => throwError(() => new HttpErrorResponse({ status: 500 }));
    actions.move(b, bAboveA(a, b));
    expect(list.items().map((n) => n.id)).toEqual(['a', 'b']);
    expect(hooks.failed).toEqual(['Não foi possível mover a nota.']);
  });
});
