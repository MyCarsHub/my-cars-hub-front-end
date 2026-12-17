import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, viewChild } from '@angular/core';

import { ApiErrorService } from '../../services/api-error.service';
import { NotesService } from '../../services/notes.service';
import { NotificationService } from '../../services/notification.service';
import { NOTE_CONCLUSION_MAX, NoteDto } from '../../types/note.types';
import { AlertBanner } from '../alert-banner/alert-banner';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';

/** O que a folha devolve: a nota já resolvida e se ela também foi arquivada. */
export interface NoteResolved {
  readonly before: NoteDto;
  readonly saved: NoteDto;
  readonly archived: boolean;
}

/** Respostas rápidas do canvas: um toque preenche o campo, que continua editável. */
const QUICK = ['Resolvido por telefone', 'Peça trocada', 'Motorista desistiu'];

/**
 * Concluir uma anotação (canvas AnotConcluir): o título da nota em cima, "Como foi resolvido?"
 * obrigatório (16px, sem zoom no iOS), respostas rápidas, "Arquivar ao concluir" e o botão laranja.
 * A folha chama o servidor (resolver e, se pedido, arquivar) e devolve o resultado; o desfazer é
 * da tela.
 */
@Component({
  selector: 'app-note-resolve-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, AlertBanner],
  template: `
    <app-bottom-sheet [title]="note().title" subtitle="Concluir anotação" [busy]="saving()" (closed)="closed.emit()">
      <form id="note-resolve-form" class="flex flex-col gap-5" (submit)="onSubmit($event)" data-note-resolve>
        <div class="flex flex-col gap-2">
          <label for="note-conclusion" class="flex items-baseline justify-between gap-3 text-sm font-medium text-fg-muted">
            Como foi resolvido?
            <span class="text-xs font-normal text-fg-subtle">Obrigatório</span>
          </label>
          <textarea
            id="note-conclusion"
            rows="4"
            data-autofocus
            data-note-conclusion-input
            required
            [attr.maxlength]="max"
            [value]="text()"
            [attr.aria-invalid]="showError() ? true : null"
            [attr.aria-describedby]="showError() ? 'note-conclusion-error' : 'note-conclusion-count'"
            class="w-full min-h-28 rounded-xl border border-edge-field bg-surface px-3.5 py-3 text-base leading-[1.45] text-fg
                   placeholder:text-fg-faint resize-y focus:outline-none focus:ring-2 focus:ring-primary-400"
            placeholder="O que foi feito para fechar esta nota"
            (input)="onInput($event)"
            (keydown.meta.enter)="submit()"
            (keydown.control.enter)="submit()"
          ></textarea>
          @if (showError()) {
            <span id="note-conclusion-error" class="text-xs text-rose-700 dark:text-rose-300" data-note-conclusion-error>
              Conte em poucas palavras como foi resolvido.
            </span>
          } @else {
            <span id="note-conclusion-count" class="self-end text-xs text-fg-subtle tabular-nums">{{ count() }} de {{ max }}</span>
          }
        </div>

        <div class="-mx-5 lg:-mx-6 px-5 lg:px-6 flex gap-2 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Respostas rápidas">
          @for (q of quick; track q) {
            <button type="button"
                    class="press shrink-0 min-h-11 px-4 rounded-full bg-surface-strong text-sm font-medium text-fg-soft hover:text-fg
                           focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                    (click)="pick(q)">{{ q }}</button>
          }
        </div>

        <div class="flex min-h-11 items-center justify-between gap-3">
          <span id="note-archive-label" class="text-base text-fg">Arquivar ao concluir</span>
          <button
            type="button"
            role="switch"
            data-note-archive-switch
            aria-labelledby="note-archive-label"
            [attr.aria-checked]="archive()"
            class="relative h-8 w-[52px] shrink-0 rounded-full transition-colors duration-200 motion-reduce:transition-none
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
            [class]="archive() ? 'bg-primary-500' : 'bg-surface-strong'"
            (click)="archive.set(!archive())"
          >
            <span class="absolute left-[3px] top-[3px] size-[26px] rounded-full bg-white shadow
                         transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
                  [class.translate-x-5]="archive()"></span>
          </button>
        </div>

        @if (error(); as e) {
          <app-alert-banner variant="error" [message]="e" />
        }
      </form>

      <div sheetFooter class="flex gap-3">
        <button type="button"
                class="press min-h-12 px-5 rounded-xl text-fg-soft font-semibold hover:text-fg
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                (click)="sheet().requestClose()">Cancelar</button>
        <button type="submit" form="note-resolve-form" data-note-resolve-save
                class="press flex-1 lg:flex-none inline-flex items-center justify-center gap-2 min-h-12 px-6 rounded-xl
                       bg-primary-500 hover:bg-primary-600 text-white font-semibold disabled:opacity-60
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
                [disabled]="saving()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 10-10" /></svg>
          {{ saving() ? 'Concluindo…' : 'Concluir' }}
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class NoteResolveSheet {
  private readonly notes = inject(NotesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly toasts = inject(NotificationService);

  readonly note = input.required<NoteDto>();
  readonly resolved = output<NoteResolved>();
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly max = NOTE_CONCLUSION_MAX;
  protected readonly quick = QUICK;
  readonly text = signal('');
  readonly archive = signal(false);
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly count = computed(() => this.text().length);
  protected readonly showError = computed(() => this.submitted() && !this.text().trim());

  protected onInput(event: Event): void {
    this.text.set((event.target as HTMLTextAreaElement).value.slice(0, NOTE_CONCLUSION_MAX));
  }

  protected pick(answer: string): void {
    this.text.set(answer);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submit();
  }

  /** Resolve e, com o interruptor ligado, arquiva em seguida. */
  submit(): void {
    if (this.saving()) return;
    this.submitted.set(true);
    const conclusion = this.text().trim();
    if (!conclusion) return;
    const before = this.note();
    this.saving.set(true);
    this.error.set(null);
    this.notes.resolve(before.id, conclusion).subscribe({
      next: (saved) => (this.archive() ? this.archiveAfter(before, saved) : this.finish(before, saved, false)),
      error: (err: unknown) => {
        this.saving.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível concluir a nota.'));
      },
    });
  }

  /**
   * Arquivar que falha depois de resolver: a nota já está concluída e fica na lista; o aviso
   * diz o que não aconteceu, para ninguém procurar a nota em Arquivadas.
   */
  private archiveAfter(before: NoteDto, saved: NoteDto): void {
    this.notes.archiveNote(saved.id).subscribe({
      next: (archived) => this.finish(before, archived, true),
      error: (err: unknown) => {
        this.toasts.error(this.apiErrors.messageFor(err, 'A nota foi concluída, mas não foi possível arquivar.'));
        this.finish(before, saved, false);
      },
    });
  }

  private finish(before: NoteDto, saved: NoteDto, archived: boolean): void {
    this.saving.set(false);
    this.resolved.emit({ before, saved, archived });
    this.sheet().requestClose(true);
  }
}
