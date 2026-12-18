import { HttpErrorResponse } from '@angular/common/http';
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
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';

import { ApiErrorService } from '../../services/api-error.service';
import { NoteLinksService } from '../../services/note-links.service';
import { NotesService } from '../../services/notes.service';
import {
  NOTE_BODY_MAX,
  NOTE_LINK_LABEL,
  NOTE_TITLE_MAX,
  NoteDto,
  NoteKind,
  NoteLinkType,
  NoteRequest,
} from '../../types/note.types';
import { AlertBanner } from '../alert-banner/alert-banner';
import { BottomSheet } from '../core/bottom-sheet/bottom-sheet';
import { DateField } from '../core/date-field/date-field';
import { FilterChipGroup, FilterChipOption } from '../filter-chip-group/filter-chip-group';
import { SearchSelect } from '../search-select/search-select';
import { NoteKindPicker } from './note-kind-picker';

/** Vínculo já decidido por quem abriu (painel de um carro, de um motorista...). */
export interface NoteLinkPreset {
  readonly type: NoteLinkType;
  readonly id: string;
  /** "ABC1D23", "Maria Souza": o que a folha mostra no lugar do seletor. */
  readonly label: string;
}

export const NOTE_STALE_MESSAGE = 'A nota foi alterada por outra pessoa. Recarregue.';

type LinkChoice = NoteLinkType | 'NONE';

const LINK_OPTIONS: readonly FilterChipOption<LinkChoice>[] = [
  { value: 'NONE', label: 'Nenhum' },
  ...(['VEHICLE', 'RENTAL', 'INSPECTION', 'DRIVER', 'OWNER'] as const).map((t) => ({
    value: t as LinkChoice,
    label: NOTE_LINK_LABEL[t],
  })),
];

const FIELD =
  'w-full rounded-xl border border-edge-field bg-surface px-3.5 text-base text-fg ' +
  'placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-primary-400';

/**
 * Criar ou editar uma anotação. Folha de baixo no celular, diálogo no computador (o
 * `app-bottom-sheet`). Vínculo em chips, como os filtros; o dia já vem com o dia
 * escolhido no calendário. O tipo vem pintado na cor do cartão (canvas AnotFolha). Na edição manda o `modifiedAt` carregado: se outra pessoa salvou
 * antes, o servidor responde 409 e a folha pede para recarregar em vez de sobrescrever.
 */
@Component({
  selector: 'app-note-form-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, BottomSheet, DateField, FilterChipGroup, SearchSelect, AlertBanner, NoteKindPicker],
  template: `
    <app-bottom-sheet [title]="heading()" [busy]="saving()" [quietScroll]="true" (closed)="closed.emit()">
      <form id="note-form" class="flex flex-col gap-5" (submit)="onSubmit($event)" data-note-form>
        <app-note-kind-picker [value]="kind()" (valueChange)="kind.set($event)" />

        <label class="flex flex-col gap-1.5">
          <span class="text-sm font-medium text-fg-muted">Título</span>
          <input
            type="text"
            data-autofocus
            data-note-title
            autocomplete="off"
            enterkeyhint="done"
            [attr.maxlength]="titleMax"
            [formControl]="title"
            [attr.aria-invalid]="titleError() ? true : null"
            [attr.aria-describedby]="titleError() ? 'note-title-error' : null"
            [class]="fieldClass + ' min-h-12'"
            [placeholder]="placeholder()"
          />
          @if (titleError(); as e) {
            <span id="note-title-error" class="text-xs text-rose-700 dark:text-rose-300">{{ e }}</span>
          }
        </label>

        <label class="flex flex-col gap-1.5">
          <span class="text-sm font-medium text-fg-muted">Detalhes <span class="text-fg-subtle font-normal">(opcional)</span></span>
          <textarea
            rows="3"
            data-note-body
            [attr.maxlength]="bodyMax"
            [formControl]="body"
            [class]="fieldClass + ' py-3 min-h-24 resize-y'"
            placeholder="O que aconteceu, o que falta fazer…"
            (keydown.meta.enter)="save()"
            (keydown.control.enter)="save()"
          ></textarea>
        </label>

        <app-date-field label="Dia" [value]="dueDate()" (valueChange)="dueDate.set($event)" />

        @if (preset(); as p) {
          <div class="flex flex-col gap-1.5" data-note-link-locked>
            <span class="text-sm font-medium text-fg-muted">Vinculada a</span>
            <p class="min-h-12 flex items-center rounded-xl bg-surface-sunken px-4 text-base text-fg-body">
              {{ linkWord(p.type) }} · {{ p.label }}
            </p>
          </div>
        } @else {
          <fieldset class="flex flex-col gap-2">
            <legend class="text-sm font-medium text-fg-muted mb-2">Vincular a</legend>
            <app-filter-chip-group ariaLabel="Vincular a" [scrollable]="true" [options]="linkOptions"
                                   [value]="linkType()" (selectionChange)="pickType($event)" />
            @if (linkType() !== 'NONE') {
              <div class="mt-2">
                <app-search-select
                  testId="note-link"
                  [label]="linkWord(linkType())"
                  placeholder="Escolha"
                  searchPlaceholder="Buscar"
                  emptyText="Nada encontrado."
                  [options]="linkChoices()"
                  [value]="linkId()"
                  [error]="linkError()"
                  (valueChange)="linkId.set($event)"
                />
              </div>
            }
          </fieldset>
        }

        @if (error(); as e) {
          <app-alert-banner variant="error" [message]="e" />
        }
        @if (stale()) {
          <div class="flex flex-col gap-2" data-note-stale>
            <app-alert-banner variant="warning" [message]="staleMessage" />
            <button type="button" class="press self-start min-h-11 px-4 rounded-xl border border-edge text-fg-soft font-semibold
                                         focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                    (click)="reload.emit()">Recarregar</button>
          </div>
        }
      </form>

      <div sheetFooter class="flex flex-col-reverse lg:flex-row gap-3 lg:justify-end">
        @if (canResolve()) {
          <button type="button" data-note-form-resolve
                  class="press lg:mr-auto inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-xl bg-surface-strong text-fg font-semibold
                         focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                  [disabled]="saving()"
                  (click)="askResolve()">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
                 stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 10-10" /></svg>
            Concluir
          </button>
        }
        <button type="button" class="press min-h-12 px-5 rounded-xl text-fg-soft font-semibold hover:text-fg
                                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                (click)="sheet().requestClose()">Cancelar</button>
        <button type="submit" form="note-form" data-note-save
                class="press min-h-12 px-6 rounded-xl bg-primary-500 hover:bg-primary-600 text-white font-semibold
                       disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
                [disabled]="saving() || stale()">
          {{ saving() ? 'Salvando…' : isEdit() ? 'Salvar' : 'Criar' }}
        </button>
      </div>
    </app-bottom-sheet>
  `,
})
export class NoteFormSheet implements OnInit {
  private readonly notes = inject(NotesService);
  private readonly links = inject(NoteLinksService);
  private readonly apiErrors = inject(ApiErrorService);

  /** Nota em edição; `null` cria. */
  readonly note = input<NoteDto | null>(null);
  /** Dia inicial (`yyyy-MM-dd`) de uma nota nova. */
  readonly defaultDate = input('');
  readonly defaultKind = input<NoteKind>('TASK');
  /** Vínculo fixo (painel de uma entidade): some o seletor. */
  readonly preset = input<NoteLinkPreset | null>(null);

  readonly saved = output<NoteDto>();
  readonly closed = output<void>();
  /** 409: a tela recarrega a lista e fecha a folha. */
  readonly reload = output<void>();
  /** "Concluir" da edição: a tela fecha esta folha e abre a da conclusão. */
  readonly resolve = output<NoteDto>();

  protected readonly sheet = viewChild.required(BottomSheet);
  protected readonly linkOptions = LINK_OPTIONS;
  protected readonly fieldClass = FIELD;
  protected readonly titleMax = NOTE_TITLE_MAX;
  protected readonly bodyMax = NOTE_BODY_MAX;
  protected readonly staleMessage = NOTE_STALE_MESSAGE;

  readonly title = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(NOTE_TITLE_MAX)],
  });
  readonly body = new FormControl('', { nonNullable: true, validators: [Validators.maxLength(NOTE_BODY_MAX)] });
  /** O título como sinal, para o erro reagir ao digitar. */
  private readonly titleValue = toSignal(this.title.valueChanges, { initialValue: '' });
  readonly kind = signal<NoteKind>('TASK');
  readonly dueDate = signal('');
  readonly linkType = signal<LinkChoice>('NONE');
  readonly linkId = signal('');

  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly stale = signal(false);

  protected readonly isEdit = computed(() => this.note() !== null);
  /** Só na edição de uma nota pendente, e só se a tela ouvir o pedido. */
  readonly canResolve = input(false);
  protected readonly heading = computed(() => (this.isEdit() ? 'Editar anotação' : 'Nova anotação'));
  protected readonly placeholder = computed(() =>
    this.kind() === 'COMPLAINT' ? 'Ex.: Cliente reclamou do ar-condicionado' : 'Ex.: Levar o carro para alinhar',
  );
  protected readonly titleError = computed(() =>
    this.submitted() && !this.titleValue().trim() ? 'Dê um título para a nota.' : null,
  );
  protected readonly linkChoices = computed(() => {
    const type = this.linkType();
    return type === 'NONE' ? [] : this.links.optionsFor(type)();
  });
  protected readonly linkError = computed(() =>
    this.submitted() && this.linkType() !== 'NONE' && !this.linkId() ? 'Escolha um item ou marque Nenhum.' : null,
  );
  ngOnInit(): void {
    const n = this.note();
    if (n) {
      this.title.setValue(n.title);
      this.body.setValue(n.body ?? '');
      this.kind.set(n.kind);
      this.dueDate.set(n.dueDate ?? '');
      this.linkType.set(n.linkType ?? 'NONE');
      this.linkId.set(n.linkId ?? '');
      if (n.linkType) this.links.ensure(n.linkType);
    } else {
      this.kind.set(this.defaultKind());
      this.dueDate.set(this.defaultDate());
    }
  }

  protected askResolve(): void {
    const n = this.note();
    if (n) this.resolve.emit(n);
  }

  protected linkWord(type: LinkChoice): string {
    return type === 'NONE' ? '' : NOTE_LINK_LABEL[type];
  }

  protected pickType(type: LinkChoice): void {
    this.linkType.set(type);
    this.linkId.set('');
    if (type !== 'NONE') this.links.ensure(type);
  }

  /** O corpo que vai ao servidor; `null` quando falta algo obrigatório. */
  request(): NoteRequest | null {
    const title = this.title.value.trim();
    const preset = this.preset();
    const type = preset ? preset.type : this.linkType();
    const id = preset ? preset.id : this.linkId();
    if (!title || (type !== 'NONE' && !id)) return null;
    return {
      title,
      body: this.body.value.trim() || null,
      kind: this.kind(),
      dueDate: this.dueDate() || null,
      linkType: type === 'NONE' ? null : type,
      linkId: type === 'NONE' ? null : id,
      modifiedAt: this.note()?.modifiedAt ?? null,
    };
  }

  /** Sem `NgForm` (o form não tem `formGroup`): o envio nativo é barrado aqui. */
  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.save();
  }

  protected save(): void {
    if (this.saving() || this.stale()) return;
    this.submitted.set(true);
    const body = this.request();
    if (!body) return;
    this.saving.set(true);
    this.error.set(null);
    const current = this.note();
    const call = current ? this.notes.update(current.id, body) : this.notes.create(body);
    call.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.saved.emit(saved);
        this.sheet().requestClose(true);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        if (err instanceof HttpErrorResponse && err.status === 409) {
          this.apiErrors.claim(err);
          this.stale.set(true);
          return;
        }
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível salvar a nota.'));
      },
    });
  }
}
