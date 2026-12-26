import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { AccessService } from '../../services/access.service';
import { ApiErrorService } from '../../services/api-error.service';
import { NotesService } from '../../services/notes.service';
import { NotificationService } from '../../services/notification.service';
import { UiNext } from '../../services/ui-next.service';
import { NoteDto, NoteKind, NoteLinkType } from '../../types/note.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { Button } from '../core/button/button';
import { Icon } from '../core/icon/icon';
import { ListChevron, ListGroup, ListRow } from '../core/list-group/list-group';
import { PageCard } from '../core/page-card/page-card';
import { NoteDetailSheet } from './note-detail-sheet';
import { NoteFormSheet, NoteLinkPreset } from './note-form-sheet';
import { NoteListState } from './note-list-state';
import { NoteResolveSheet, NoteResolved } from './note-resolve-sheet';
import { NoteRow } from './note-row';

/** Quantas notas o painel mostra antes do "Ver todas". */
export const NOTES_PANEL_SIZE = 5;

/**
 * "Anotações" dentro do detalhe de um veículo, aluguel, vistoria, motorista ou proprietário:
 * as últimas notas daquela ficha, o concluir (pela folha "Concluir", com a conclusão), e "Nova"
 * já vinculada a ela. "Ver todas" abre a
 * página Anotações filtrada pela ficha. O vínculo é a própria tela, então o chip some; o tipo
 * aparece (a reclamação de um aluguel ou vistoria se destaca pelo chip vermelho).
 */
@Component({
  selector: 'app-notes-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, ListChevron, ListGroup, ListRow, PageCard, NoteRow, NoteFormSheet, NoteDetailSheet, NoteResolveSheet, RouterLink],
  host: { class: 'min-w-0', '[class.block]': 'visible()', '[class.hidden]': '!visible()' },
  template: `
    @if (!visible()) {
      <!-- Who does not see Anotações has no card of it in the record. -->
    } @else if (next() && grouped()) {
      <app-list-group heading="Anotações" flushTop data-notes-panel>
        <span groupNote class="-mt-4 -mb-1 flex items-center gap-1">
          @if (total() > 0) {
            <a [routerLink]="['/anotacoes']" [queryParams]="{ vinculo: linkType(), id: linkId() }" [class]="noteLink" data-notes-see-all
              >Ver todas{{ total() > shown().length ? ' (' + total() + ')' : '' }}</a>
          }
          @if (writable()) {
            <button type="button" [class]="noteLink" aria-label="Nova anotação" data-notes-add (click)="creating.set(true)">Nova</button>
          }
        </span>
        @if (loading() && shown().length === 0) {
          <div class="mx-card my-4 h-6 rounded-inner bg-placeholder-fill animate-pulse motion-reduce:animate-none" aria-busy="true"></div>
        } @else if (error(); as e) {
          <p class="m-0 px-card py-3 text-base text-danger-note" role="alert">{{ e }}
            <button type="button" class="min-h-11 font-semibold underline underline-offset-2" (click)="load()">Tentar de novo</button>
          </p>
        } @else {
          @for (note of shown(); track note.id) {
            <app-note-row
              [note]="note"
              [today]="today"
              [showLink]="false"
              [busy]="state.busy().has(note.id)"
              (toggled)="toggle($event)"
              (opened)="detail.set($event)"
            />
          } @empty {
            @if (writable()) {
              <button type="button" appListRow data-notes-empty (click)="creating.set(true)">
                <app-icon class="w-8 flex-none justify-center text-fg" name="note" />
                <span class="t"><b>Nenhuma anotação</b><small>Anote o que precisa lembrar</small></span>
                <app-list-chevron />
              </button>
            } @else {
              <p class="m-0 px-card py-3 text-base text-fg-muted" data-notes-empty>Nenhuma anotação.</p>
            }
          }
        }
      </app-list-group>
    } @else if (next()) {
      <app-page-card title="Anotações" data-notes-panel>
        @if (total() > 0) {
          <a cardActions [routerLink]="['/anotacoes']" [queryParams]="{ vinculo: linkType(), id: linkId() }"
             class="press -my-2.5 inline-flex min-h-11 items-center rounded-button px-2 text-sm text-fg-muted hover:text-fg
                    focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
             data-notes-see-all>Ver todas{{ total() > shown().length ? ' (' + total() + ')' : '' }}</a>
        }
        <div class="p-4 sm:p-6">
          @if (loading() && shown().length === 0) {
            <div class="mb-4 h-6 w-2/3 rounded-md bg-placeholder-fill animate-pulse motion-reduce:animate-none" aria-busy="true"></div>
          } @else if (error(); as e) {
            <p class="mb-4 text-base text-danger-note" role="alert">{{ e }}
              <button type="button" class="min-h-11 font-semibold underline underline-offset-2" (click)="load()">Tentar de novo</button>
            </p>
          } @else if (shown().length > 0) {
            <div class="-mx-4 mb-3">
              @for (note of shown(); track note.id) {
                <app-note-row
                  [note]="note"
                  [today]="today"
                  [showLink]="false"
                  [busy]="state.busy().has(note.id)"
                  (toggled)="toggle($event)"
                  (opened)="detail.set($event)"
                />
              }
            </div>
          } @else {
            <p class="text-base text-fg-muted" [class.mb-4]="writable()" data-notes-empty>Nenhuma anotação.{{ writable() && emptyHint() ? ' ' + emptyHint() : '' }}</p>
          }
          @if (writable()) {
            <button type="button" appButton="outline" small data-notes-add (click)="creating.set(true)">
              <app-icon name="plus" [size]="20" />Nova anotação
            </button>
          }
        </div>
      </app-page-card>
    } @else {
    <app-list-group heading="Anotações" data-notes-panel>
      <a groupNote [routerLink]="['/anotacoes']" [queryParams]="{ vinculo: linkType(), id: linkId() }"
         class="mb-1.5 inline-flex items-center min-h-11 px-1.5 text-sm font-semibold text-primary-700 dark:text-primary-300
                focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 rounded-lg"
         data-notes-see-all>
        Ver todas{{ total() > shown().length ? ' (' + total() + ')' : '' }}
      </a>
      @if (loading() && shown().length === 0) {
        <div class="px-4 py-3 flex flex-col gap-2" aria-busy="true">
          <div class="h-5 w-2/3 rounded bg-placeholder-fill animate-pulse"></div>
          <div class="h-4 w-1/2 rounded bg-placeholder-fill animate-pulse"></div>
        </div>
      } @else if (error(); as e) {
        <p class="px-4 py-3 text-sm text-rose-700 dark:text-rose-300" role="alert">{{ e }}
          <button type="button" class="ml-1 font-semibold underline underline-offset-2 min-h-11" (click)="load()">Tentar de novo</button>
        </p>
      } @else {
        @for (note of shown(); track note.id) {
          <app-note-row
            [note]="note"
            [today]="today"
            [showLink]="false"
            [busy]="state.busy().has(note.id)"
            (toggled)="toggle($event)"
            (opened)="detail.set($event)"
          />
        } @empty {
          <p class="px-4 pt-4 pb-1 text-sm text-fg-subtle" data-notes-empty>{{ emptyText() }}</p>
        }
      }
      @if (writable()) {
      <button type="button" class="press w-full flex items-center gap-3 px-4 min-h-12 py-4 text-left text-[15px] font-semibold
                                   text-primary-700 dark:text-primary-300 focus:outline-none focus-visible:ring-2
                                   focus-visible:ring-inset focus-visible:ring-primary-400 [--press-scale:0.99]"
              data-notes-add (click)="creating.set(true)">
        <span class="size-6 rounded-full bg-primary-500 text-white grid place-items-center" aria-hidden="true">
          <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M8 3v10M3 8h10" /></svg>
        </span>
        Nova anotação
      </button>
      }
    </app-list-group>
    }

    @if (creating()) {
      <app-note-form-sheet
        [preset]="preset()"
        [defaultDate]="today"
        [defaultKind]="defaultKind()"
        (saved)="onSaved($event)"
        (reload)="creating.set(false); load()"
        (closed)="creating.set(false)"
      />
    }
    @if (editing(); as n) {
      <app-note-form-sheet
        [note]="n"
        [preset]="preset()"
        (saved)="onSaved($event)"
        (reload)="editing.set(null); load()"
        (closed)="editing.set(null)"
      />
    }
    @if (detail(); as n) {
      <app-note-detail-sheet
        [note]="n"
        [showLink]="false"
        (changed)="state.replace($event)"
        (resolve)="openResolve($event)"
        (removed)="onRemoved($event)"
        (edit)="openEdit($event)"
        (closed)="detail.set(null)"
      />
    }
    @if (resolving(); as n) {
      <app-note-resolve-sheet [note]="n" (resolved)="onResolved($event)" (closed)="resolving.set(null)" />
    }
  `,
})
export class NotesPanel {
  protected readonly next = inject(UiNext).on;
  private readonly access = inject(AccessService);
  protected readonly visible = computed(() => this.access.canSee('NOTES'));
  protected readonly writable = computed(() => this.access.canChange('NOTES'));
  private readonly notes = inject(NotesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly toasts = inject(NotificationService);

  /** Visual novo: título sobre o cartão, na página cujas outras seções são `app-list-group`. */
  readonly grouped = input(false, { transform: booleanAttribute });
  protected readonly noteLink =
    'press inline-flex min-h-11 items-center rounded-button px-1.5 text-sm font-semibold text-primary-700 ' +
    'dark:text-primary-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400';

  readonly linkType = input.required<NoteLinkType>();
  readonly linkId = input.required<string>();
  /** "ABC1D23", "Maria Souza": aparece na folha de criar no lugar do seletor. */
  readonly linkLabel = input('');
  /** Visual novo: o que anotar aqui, depois de "Nenhuma anotação.", nas palavras da página. */
  readonly emptyHint = input('');
  /** Aluguel e vistoria abrem a criação em Reclamação; o resto em Tarefa. */
  readonly defaultKind = input<NoteKind>('TASK');

  protected readonly today = todayInBusinessTz();
  protected readonly state = new NoteListState((id, status) => this.notes.setStatus(id, status));
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly total = signal(0);
  protected readonly creating = signal(false);

  /** "Nova anotação" de fora do painel (o menu do detalhe do veículo): a mesma folha de criar. */
  startCreate(): void {
    this.creating.set(true);
  }
  protected readonly editing = signal<NoteDto | null>(null);
  protected readonly detail = signal<NoteDto | null>(null);
  /** Nota na folha "Concluir". */
  protected readonly resolving = signal<NoteDto | null>(null);

  protected readonly shown = computed(() => this.state.items().slice(0, NOTES_PANEL_SIZE));
  protected readonly preset = computed<NoteLinkPreset>(() => ({
    type: this.linkType(),
    id: this.linkId(),
    label: this.linkLabel() || 'esta ficha',
  }));
  protected readonly emptyText = computed(() =>
    this.linkType() === 'RENTAL' || this.linkType() === 'INSPECTION'
      ? `Nenhuma anotação.${this.writable() ? ' Registre combinados e reclamações aqui.' : ''}`
      : `Nenhuma anotação.${this.writable() ? ' Anote o que precisa lembrar.' : ''}`,
  );

  constructor() {
    effect(() => {
      const id = this.linkId();
      this.linkType();
      if (id) untracked(() => this.load());
    });
  }

  load(): void {
    if (!this.visible()) return;
    this.loading.set(true);
    this.error.set(null);
    this.notes.forEntity(this.linkType(), this.linkId(), NOTES_PANEL_SIZE).subscribe({
      next: (page) => {
        this.state.items.set(page.content);
        this.total.set(page.total);
        this.loading.set(false);
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar as anotações.'));
      },
    });
  }

  /** Pendente abre a folha "Concluir" (a conclusão é obrigatória); feita desmarca e reabre. */
  protected toggle(note: NoteDto): void {
    if (note.status === 'OPEN') {
      this.resolving.set(note);
      return;
    }
    this.state.toggle(note, undefined, (err) =>
      this.toasts.error(this.apiErrors.messageFor(err, 'Não foi possível mudar o status.')),
    );
  }

  protected onSaved(note: NoteDto): void {
    const isNew = !this.state.items().some((n) => n.id === note.id);
    if (isNew) {
      this.state.prepend(note);
      this.total.update((t) => t + 1);
    } else {
      this.state.replace(note);
    }
  }

  protected openResolve(note: NoteDto): void {
    this.detail.set(null);
    this.resolving.set(note);
  }

  /** Concluída fica na lista como "Feita"; arquivada ao concluir sai dela. */
  protected onResolved({ saved, archived }: NoteResolved): void {
    if (archived) this.onRemoved(saved.id);
    else this.state.replace(saved);
    this.toasts.success(archived ? 'Anotação resolvida e arquivada.' : 'Anotação resolvida.');
  }

  protected onRemoved(id: string): void {
    this.state.remove(id);
    this.total.update((t) => Math.max(0, t - 1));
  }

  protected openEdit(note: NoteDto): void {
    this.detail.set(null);
    this.editing.set(note);
  }
}
