import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { Observable, finalize, switchMap } from 'rxjs';

import { NoteDto, NotePriority } from '../../types/note.types';
import { NoteListState } from './note-list-state';
import { MovePlan } from './note-move';
import { NoteResolved } from './note-resolve-sheet';

/** Quanto o "Desfazer" fica na tela. */
export const UNDO_MS = 6000;

/** O pedaço do `NotesService` que as ações usam (o teste passa um falso). */
export interface NoteActionsApi {
  reopen(id: string): Observable<NoteDto>;
  archiveNote(id: string): Observable<NoteDto>;
  unarchive(id: string): Observable<NoteDto>;
  setPriority(id: string, priority: NotePriority): Observable<NoteDto>;
  move(id: string, body: MovePlan['request']): Observable<NoteDto>;
}

export interface NoteActionsHooks {
  /** Mês, contadores e "Para hoje" refletem a mudança. */
  readonly changed: () => void;
  /** Recarrega a lista do servidor (409 da ordem, desfazer que mexe na ordem). */
  readonly reload: () => void;
  /** Lista mostrando as arquivadas? */
  readonly total: (delta: number) => void;
  readonly fail: (err: unknown, fallback: string) => void;
  readonly info: (message: string) => void;
  /** Uma mudança otimista começou: a lista em voo já nasceu velha (ver `NoteLoadGate`). */
  readonly begin: () => void;
  /** A mudança terminou, com sucesso ou não. */
  readonly settle: () => void;
}

export interface UndoOffer {
  readonly id: number;
  readonly message: string;
  readonly run: () => void;
}

const MOVE_STALE = 'A ordem mudou em outro lugar. A lista foi atualizada.';

/**
 * Ações da lista de anotações que passam pelo servidor: resolver (vem pronto da folha), reabrir,
 * arquivar, desarquivar, prioridade e arrastar. A lista muda na hora (otimista) e uma falha
 * devolve o estado anterior. Resolver e arquivar oferecem "Desfazer" por {@link UNDO_MS}.
 */
export class NoteActions {
  readonly undo = signal<UndoOffer | null>(null);
  private undoTimer: ReturnType<typeof setTimeout> | null = null;
  private nextId = 1;

  constructor(
    private readonly api: NoteActionsApi,
    private readonly list: NoteListState,
    private readonly hooks: NoteActionsHooks,
  ) {}

  /** A folha resolveu (e talvez arquivou): o cartão vira "Resolvida" ou sai da lista. */
  resolved(result: NoteResolved): void {
    const { before, saved, archived } = result;
    // A folha já falou com o servidor: uma lista pedida antes disso não vale mais.
    this.hooks.begin();
    if (archived) this.dropFromList(saved.id);
    else this.list.replace(saved);
    this.hooks.settle();
    this.hooks.changed();
    const word = before.kind === 'COMPLAINT' ? 'Reclamação resolvida' : before.kind === 'TASK' ? 'Tarefa resolvida' : 'Anotação resolvida';
    this.offer(archived ? `${word} e arquivada` : word, () => {
      const back = this.track(
        archived
          ? this.api.unarchive(saved.id).pipe(switchMap(() => this.api.reopen(saved.id)))
          : this.api.reopen(saved.id),
      );
      back.subscribe({
        next: (note) => {
          if (archived) this.hooks.reload();
          else this.list.replace(note);
          this.hooks.changed();
        },
        error: (err: unknown) => this.hooks.fail(err, 'Não foi possível desfazer.'),
      });
    });
  }

  reopen(note: NoteDto): void {
    this.list.setBusy(note.id, true);
    this.track(this.api.reopen(note.id)).subscribe({
      next: (saved) => {
        this.list.setBusy(note.id, false);
        this.list.replace(saved);
        this.hooks.changed();
      },
      error: (err: unknown) => {
        this.list.setBusy(note.id, false);
        this.hooks.fail(err, 'Não foi possível reabrir a nota.');
      },
    });
  }

  /** Sai da lista na hora; "Desfazer" desarquiva e a lista volta do servidor. */
  archive(note: NoteDto): void {
    const snapshot = this.list.items();
    const call = this.track(this.api.archiveNote(note.id));
    this.dropFromList(note.id);
    call.subscribe({
      next: () => {
        this.hooks.changed();
        this.offer('Anotação arquivada', () => this.restore(this.api.unarchive(note.id)));
      },
      error: (err: unknown) => {
        this.list.items.set(snapshot);
        this.hooks.total(1);
        this.hooks.fail(err, 'Não foi possível arquivar a nota.');
      },
    });
  }

  /** Na lista de arquivadas: volta para a lista do dia; "Desfazer" arquiva de novo. */
  unarchive(note: NoteDto): void {
    const snapshot = this.list.items();
    const call = this.track(this.api.unarchive(note.id));
    this.dropFromList(note.id);
    call.subscribe({
      next: () => {
        this.hooks.changed();
        this.offer('Anotação desarquivada', () => this.restore(this.api.archiveNote(note.id)));
      },
      error: (err: unknown) => {
        this.list.items.set(snapshot);
        this.hooks.total(1);
        this.hooks.fail(err, 'Não foi possível desarquivar a nota.');
      },
    });
  }

  /** "Priorizar"/"Tirar prioridade" do menu: o cartão troca de grupo e a lista volta do servidor. */
  setPriority(note: NoteDto, priority: NotePriority): void {
    const snapshot = this.list.items();
    const call = this.track(this.api.setPriority(note.id, priority));
    this.list.replace({ ...note, priority });
    this.list.setBusy(note.id, true);
    call.subscribe({
      next: () => {
        this.list.setBusy(note.id, false);
        this.hooks.reload();
      },
      error: (err: unknown) => {
        this.list.setBusy(note.id, false);
        this.list.items.set(snapshot);
        this.hooks.fail(err, 'Não foi possível mudar a prioridade.');
      },
    });
  }

  /** Arrastar: a ordem nova na hora; 409 (vizinhos velhos) recarrega a lista sem erro vermelho. */
  move(note: NoteDto, plan: MovePlan): void {
    const snapshot = this.list.items();
    const call = this.track(this.api.move(note.id, plan.request));
    this.list.items.set(plan.next);
    call.subscribe({
      next: (saved) => this.list.replace(saved),
      error: (err: unknown) => {
        if (err instanceof HttpErrorResponse && err.status === 409) {
          this.hooks.info(MOVE_STALE);
          this.hooks.reload();
          return;
        }
        this.list.items.set(snapshot);
        this.hooks.fail(err, 'Não foi possível mover a nota.');
      },
    });
  }

  runUndo(): void {
    const offer = this.undo();
    this.clearUndo();
    offer?.run();
  }

  clearUndo(): void {
    if (this.undoTimer) clearTimeout(this.undoTimer);
    this.undoTimer = null;
    this.undo.set(null);
  }

  private offer(message: string, run: () => void): void {
    this.clearUndo();
    const offer = { id: this.nextId++, message, run };
    this.undo.set(offer);
    this.undoTimer = setTimeout(() => {
      if (this.undo()?.id === offer.id) this.undo.set(null);
    }, UNDO_MS);
  }

  /** O "Desfazer" de arquivar/desarquivar: a posição volta do servidor. */
  private restore(call: Observable<NoteDto>): void {
    this.track(call).subscribe({
      next: () => {
        this.hooks.reload();
        this.hooks.changed();
      },
      error: (err: unknown) => this.hooks.fail(err, 'Não foi possível desfazer.'),
    });
  }

  /**
   * Marca a mudança em voo do pedido ao fim: o `reload` pedido no `next` só sai depois do
   * `settle`, então a lista nova já vê a mudança. Público para as mudanças que não passam por
   * aqui (a caixinha do "Para hoje", o reabrir e o arquivar do detalhe).
   */
  track<T>(call: Observable<T>): Observable<T> {
    this.hooks.begin();
    return call.pipe(finalize(() => this.hooks.settle()));
  }

  private dropFromList(id: string): void {
    if (!this.list.items().some((n) => n.id === id)) return;
    this.list.remove(id);
    this.hooks.total(-1);
  }
}
