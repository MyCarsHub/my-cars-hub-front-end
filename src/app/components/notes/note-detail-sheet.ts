import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { AccessService } from '../../services/access.service';
import { ApiErrorService } from '../../services/api-error.service';
import { NoteLinksService } from '../../services/note-links.service';
import { NotesService } from '../../services/notes.service';
import { NOTE_KIND_LABEL, NOTE_LINK_LABEL, NOTE_LINK_ROUTE, NoteDto, NoteEventDto, isCheckable } from '../../types/note.types';
import { NOTE_KIND_TONE, dayLabel, firstName, timelineItem } from '../../utils/note-view';
import { formatDayMonthTime, parseServerTime } from '../../utils/server-time';
import { AlertBanner } from '../alert-banner/alert-banner';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { StatusChip } from '../core/status-chip/status-chip';
import { NoteCheck } from './note-check';

/** Envolve um pedido que muda a nota (a página passa o `NoteActions.track`). */
export type NoteTracker = <T>(call: Observable<T>) => Observable<T>;

const UNTRACKED: NoteTracker = (call) => call;

/**
 * Detalhe de uma anotação: o texto inteiro, o concluir, e o histórico ("Lorran mudou o status
 * para Feita · 16/12, 14:32"; edição mostra antes → depois). O círculo de uma pendente pede a
 * folha "Concluir" (a conclusão é obrigatória: quem abre é a tela); o de uma feita reabre.
 * Editar e Arquivar no rodapé, no lugar e nas cores do `app-detail-actions`; Arquivar pede
 * confirmação ali mesmo.
 */
@Component({
  selector: 'app-note-detail-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, StatusChip, NoteCheck, RouterLink, AlertBanner],
  styles: `
    .tl-item { animation: tl-in 260ms cubic-bezier(0.32, 0.72, 0, 1) both; animation-delay: calc(var(--i) * 40ms); }
    @keyframes tl-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .tl-item { animation: none; } }
  `,
  template: `
    <app-bottom-sheet [title]="current().title" [subtitle]="subtitle()" [quietScroll]="true" size="lg"
                      [busy]="deleting()" (closed)="closed.emit()">
      <div class="flex flex-col gap-6" data-note-detail>
        <div class="flex flex-wrap items-center gap-2">
          <app-status-chip [tone]="kindTone()">{{ kindLabel() }}</app-status-chip>
          @if (done()) {
            <app-status-chip tone="green" data-note-done-chip>{{ resolution() ? 'Resolvida' : 'Feita' }}</app-status-chip>
          }
          @if (link(); as l) {
            <a [routerLink]="l.route" (click)="sheet().requestClose()"
               class="press inline-flex items-center h-[26px] px-2.5 rounded-full text-[12.5px] font-semibold
                      bg-chip-neutral text-fg-soft hover:text-fg
                      focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
              {{ l.label }}
            </a>
          }
        </div>

        @if (current().body) {
          <p class="text-[15.5px] leading-relaxed text-fg-body whitespace-pre-line break-words [text-wrap:pretty]" data-note-body-full>{{ current().body }}</p>
        }

        @if (resolution(); as r) {
          <div class="flex flex-col gap-1 rounded-2xl bg-surface-sunken px-4 py-3" data-note-resolution>
            <p class="text-xs font-semibold text-fg-muted">Como foi resolvido</p>
            <p class="text-[15px] leading-relaxed text-fg-body whitespace-pre-line break-words [text-wrap:pretty]">{{ r }}</p>
          </div>
        }

        @if (checkable()) {
          <div class="flex items-center gap-3 rounded-2xl bg-surface-sunken px-4 py-2" data-note-toggle-row>
            <app-note-check [done]="done()" [busy]="toggling()" [label]="(done() ? 'Reabrir ' : 'Concluir ') + current().title" (toggled)="toggle()" />
            <div class="min-w-0">
              <p class="text-[15px] font-semibold text-fg">{{ done() ? (resolution() ? 'Resolvida' : 'Feita') : 'Pendente' }}</p>
              <p class="text-xs text-fg-subtle">{{ done() ? doneLine() : 'Toque no círculo quando resolver.' }}</p>
            </div>
          </div>
        }

        <section aria-labelledby="note-history-title">
          <h3 id="note-history-title" class="text-[13px] font-semibold text-fg-muted mb-3 px-0.5">Histórico</h3>
          @if (historyError(); as e) {
            <app-alert-banner variant="error" [message]="e" />
          } @else if (historyLoading() && timeline().length === 0) {
            <div class="flex flex-col gap-3" aria-busy="true">
              <div class="h-10 rounded-xl bg-placeholder-fill animate-pulse"></div>
              <div class="h-10 rounded-xl bg-placeholder-fill animate-pulse"></div>
            </div>
          } @else {
            <ol class="flex flex-col gap-4" data-note-timeline>
              @for (item of timeline(); track item.id; let i = $index) {
                <li class="tl-item flex gap-3" [style.--i]="i">
                  <span class="mt-0.5 size-7 shrink-0 rounded-full grid place-items-center"
                        [class]="toneClass(item.tone)" aria-hidden="true">
                    @switch (item.tone) {
                      @case ('done') {
                        <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>
                      }
                      @case ('create') {
                        <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 3v10M3 8h10" /></svg>
                      }
                      @case ('reopen') {
                        <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10L3 7l3-3M3 7h7.5a3 3 0 1 1 0 6H10" /></svg>
                      }
                      @case ('archive') {
                        <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>
                      }
                      @default {
                        <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 2.5l3 3L6 13H3v-3z" /></svg>
                      }
                    }
                  </span>
                  <div class="min-w-0 flex-1">
                    <p class="text-sm text-fg">{{ item.text }} <span class="text-fg-subtle tabular-nums">· {{ item.when }}</span></p>
                    @if (item.from !== null) {
                      <p class="mt-1 text-sm break-words">
                        <span class="text-fg-subtle line-through">{{ item.from }}</span>
                        <span class="text-fg-faint" aria-label="para"> → </span>
                        <span class="text-fg-body">{{ item.to }}</span>
                      </p>
                    }
                    @if (item.quote; as q) {
                      <p class="mt-1 text-xs font-semibold text-fg-muted">{{ item.quoteLabel }}</p>
                      <p class="text-sm text-fg-body break-words whitespace-pre-line [text-wrap:pretty]" data-note-timeline-quote>{{ q }}</p>
                    }
                  </div>
                </li>
              } @empty {
                <li class="text-sm text-fg-subtle">Sem histórico ainda.</li>
              }
            </ol>
          }
        </section>

        @if (error(); as e) {
          <app-alert-banner variant="error" [message]="e" />
        }
      </div>

      <div sheetFooter>
        @if (confirming()) {
          <div class="flex flex-col gap-3" data-note-confirm role="group" aria-label="Confirmar arquivamento">
            <p class="text-sm text-fg-body">Arquivar esta nota? Ela fica em Arquivadas, com o histórico.</p>
            <div class="flex flex-col-reverse lg:flex-row gap-3 lg:justify-end">
              <button type="button" class="press min-h-11 px-4 rounded-lg text-sm font-medium text-fg-soft hover:text-fg
                                           focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                      (click)="confirming.set(false)">Cancelar</button>
              <button type="button" data-note-confirm-delete [disabled]="deleting()"
                      class="press min-h-11 px-4 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-700 text-white
                             disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                      (click)="remove()">{{ deleting() ? 'Arquivando…' : 'Arquivar' }}</button>
            </div>
          </div>
        } @else if (writable()) {
          <!-- Mesmo lugar e cores do app-detail-actions (Editar laranja, Arquivar contornado). -->
          <div class="flex flex-col lg:flex-row gap-3 w-full lg:justify-end">
            <button type="button" data-note-edit (click)="edit.emit(current())"
                    class="press w-full lg:w-auto inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-lg text-sm font-medium
                           bg-primary-500 hover:bg-primary-700 text-white transition-colors
                           focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:ring-offset-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                   stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
              Editar
            </button>
            <button type="button" data-note-delete (click)="confirming.set(true)"
                    class="press w-full lg:w-auto inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-lg text-sm font-medium
                           bg-surface text-red-700 dark:text-red-300 border border-red-300 dark:border-red-500/40 hover:bg-red-50 dark:hover:bg-red-500/10
                           transition-colors focus:outline-none focus:ring-2 focus:ring-red-200 dark:focus:ring-red-500/30">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                   stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2 2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" /></svg>
              Arquivar
            </button>
          </div>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class NoteDetailSheet implements OnInit {
  private readonly access = inject(AccessService);
  private readonly notes = inject(NotesService);
  private readonly links = inject(NoteLinksService);
  private readonly apiErrors = inject(ApiErrorService);

  readonly note = input.required<NoteDto>();
  readonly showLink = input(true);
  /** Reabrir e arquivar passam por aqui: na página, a lista lenta não pinta a nota de volta. */
  readonly track = input<NoteTracker>(UNTRACKED);

  readonly edit = output<NoteDto>();
  readonly changed = output<NoteDto>();
  /** Concluir uma pendente: a tela troca esta folha pela "Concluir". */
  readonly resolve = output<NoteDto>();
  readonly removed = output<string>();
  readonly closed = output<void>();

  protected readonly sheet = viewChild.required(BottomSheet);
  /** A nota como está agora (o concluir troca sem esperar o pai). */
  protected readonly local = signal<NoteDto | null>(null);
  protected readonly current = computed(() => this.local() ?? this.note());
  protected readonly events = signal<readonly NoteEventDto[]>([]);
  protected readonly historyLoading = signal(true);
  protected readonly historyError = signal<string | null>(null);
  protected readonly toggling = signal(false);
  protected readonly confirming = signal(false);
  protected readonly deleting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly done = computed(() => this.current().status === 'DONE');
  protected readonly resolution = computed(() => (this.done() ? this.current().resolution || null : null));
  protected readonly writable = computed(() => this.access.canChange('NOTES'));
  protected readonly checkable = computed(() => isCheckable(this.current().kind) && this.writable());
  protected readonly kindLabel = computed(() => NOTE_KIND_LABEL[this.current().kind]);
  protected readonly kindTone = computed(() => NOTE_KIND_TONE[this.current().kind]);
  protected readonly subtitle = computed(() => {
    const n = this.current();
    const who = firstName(n.authorName);
    return [n.dueDate ? `Dia ${dayLabel(n.dueDate)}` : 'Sem dia', who ? `por ${who}` : ''].filter(Boolean).join(' · ');
  });
  protected readonly doneLine = computed(() => {
    const at = parseServerTime(this.current().doneAt);
    return at ? `Concluída em ${formatDayMonthTime(at)}` : 'Concluída';
  });
  protected readonly link = computed(() => {
    const n = this.current();
    if (!this.showLink() || !n.linkType || !n.linkId) return null;
    return {
      label: `${NOTE_LINK_LABEL[n.linkType]} · ${n.linkLabel || this.links.labelOf()(n.linkType, n.linkId)}`,
      route: [NOTE_LINK_ROUTE[n.linkType], n.linkId],
    };
  });
  /** Mais recente em cima: o servidor manda o mais antigo primeiro. */
  protected readonly timeline = computed(() => {
    const labelOf = this.links.labelOf();
    return [...this.events()].reverse().map((e) => timelineItem(e, labelOf));
  });

  ngOnInit(): void {
    const n = this.note();
    // Só sem o rótulo do servidor a folha busca a lista do tipo (resposta antiga).
    if (n.linkType && !n.linkLabel) this.links.ensure(n.linkType);
    this.loadHistory();
  }

  protected toneClass(tone: string): string {
    switch (tone) {
      case 'done':
        return 'bg-emerald-500 text-white';
      case 'create':
        return 'bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-300';
      case 'archive':
        return 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200';
      default:
        return 'bg-chip-neutral text-fg-muted';
    }
  }

  private loadHistory(): void {
    this.historyLoading.set(true);
    this.historyError.set(null);
    this.notes.history(this.current().id).subscribe({
      next: (events) => {
        this.events.set(events);
        this.historyLoading.set(false);
      },
      error: (err: unknown) => {
        this.historyLoading.set(false);
        this.historyError.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o histórico.'));
      },
    });
  }

  /** Pendente: pede a folha "Concluir" (nada vai ao servidor sem a conclusão). Feita: reabre. */
  protected toggle(): void {
    if (this.toggling() || !this.checkable()) return;
    const before = this.current();
    if (before.status !== 'DONE') {
      this.resolve.emit(before);
      return;
    }
    this.local.set({ ...before, status: 'OPEN' });
    this.toggling.set(true);
    this.error.set(null);
    this.track()(this.notes.reopen(before.id)).subscribe({
      next: (saved) => {
        this.toggling.set(false);
        this.local.set(saved);
        this.changed.emit(saved);
        this.loadHistory();
      },
      error: (err: unknown) => {
        this.toggling.set(false);
        this.local.set(before);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível reabrir a nota.'));
      },
    });
  }

  protected remove(): void {
    if (this.deleting()) return;
    this.deleting.set(true);
    const id = this.current().id;
    this.track()(this.notes.archive(id)).subscribe({
      next: () => {
        this.deleting.set(false);
        this.removed.emit(id);
        this.sheet().requestClose(true);
      },
      error: (err: unknown) => {
        this.deleting.set(false);
        this.confirming.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível arquivar a nota.'));
      },
    });
  }
}
