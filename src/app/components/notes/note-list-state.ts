import { signal } from '@angular/core';
import { Observable } from 'rxjs';

import { NoteDto, NoteStatus, isCheckable } from '../../types/note.types';

/**
 * Lista de anotações de uma tela (página ou painel) com o concluir otimista: o círculo vira
 * na hora, o servidor confirma, e uma falha devolve o estado anterior. Anotação (NOTE) não
 * conclui — o servidor recusaria, então nem pede.
 */
export class NoteListState {
  readonly items = signal<readonly NoteDto[]>([]);
  /** Ids com o PATCH de status em voo (o círculo fica desabilitado). */
  readonly busy = signal<ReadonlySet<string>>(new Set());

  private readonly patch: (id: string, status: NoteStatus) => Observable<NoteDto>;

  constructor(patch: (id: string, status: NoteStatus) => Observable<NoteDto>) {
    this.patch = patch;
  }

  /** `onDone` recebe a nota do servidor; `onError` recebe o erro depois de desfazer. */
  toggle(note: NoteDto, onDone?: (saved: NoteDto) => void, onError?: (err: unknown) => void): boolean {
    if (!isCheckable(note.kind) || this.busy().has(note.id)) return false;
    const next: NoteStatus = note.status === 'DONE' ? 'OPEN' : 'DONE';
    this.replace({ ...note, status: next });
    this.setBusy(note.id, true);
    this.patch(note.id, next).subscribe({
      next: (saved) => {
        this.setBusy(note.id, false);
        this.replace(saved);
        onDone?.(saved);
      },
      error: (err: unknown) => {
        this.setBusy(note.id, false);
        this.replace(note);
        onError?.(err);
      },
    });
    return true;
  }

  replace(note: NoteDto): void {
    this.items.update((list) => list.map((n) => (n.id === note.id ? note : n)));
  }

  remove(id: string): void {
    this.items.update((list) => list.filter((n) => n.id !== id));
  }

  prepend(note: NoteDto): void {
    this.items.update((list) => [note, ...list.filter((n) => n.id !== note.id)]);
  }

  /** Ação em voo numa nota (o cartão desabilita o botão). */
  setBusy(id: string, on: boolean): void {
    this.busy.update((set) => {
      const copy = new Set(set);
      if (on) copy.add(id);
      else copy.delete(id);
      return copy;
    });
  }
}
