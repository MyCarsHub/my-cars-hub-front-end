import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AccessService } from '../../services/access.service';
import { NoteLinksService } from '../../services/note-links.service';
import { NOTE_KIND_LABEL, NOTE_LINK_ROUTE, NoteDto, isCheckable } from '../../types/note.types';
import { NOTE_KIND_TONE, authorLine } from '../../utils/note-view';
import { StatusChip } from '../core/status-chip/status-chip';
import { NoteCheck } from './note-check';

/**
 * Uma anotação na lista: círculo de concluir (tarefa e reclamação), título, começo do texto,
 * chips de tipo e de vínculo, autor e hora. O texto abre o detalhe; o chip do vínculo leva à
 * tela do carro/motorista/aluguel. Sem linha entre itens: quem separa é o espaço.
 */
@Component({
  selector: 'app-note-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NoteCheck, StatusChip, RouterLink],
  host: { class: 'block' },
  template: `
    <div class="flex gap-3 px-4 py-3" [class.pl-14]="!checkable()" data-note-row>
      @if (checkable()) {
        <span class="pt-0.5">
          <app-note-check
            [done]="done()"
            [busy]="busy()"
            [label]="checkLabel()"
            (toggled)="toggled.emit(note())"
          />
        </span>
      }
      <div class="min-w-0 flex-1">
        <button
          type="button"
          class="press block w-full text-left rounded-lg -mx-1 px-1 focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-primary-400 [--press-scale:0.99]"
          [attr.aria-label]="'Abrir ' + note().title"
          data-note-open
          (click)="opened.emit(note())"
        >
          <span
            class="block text-[15.5px] font-semibold text-fg [text-wrap:pretty] break-words
                   transition-[color,opacity] duration-200 motion-reduce:transition-none"
            [class.line-through]="done()"
            [class.text-fg-subtle]="done()"
          >{{ note().title }}</span>
          @if (note().body) {
            <span class="mt-0.5 block text-sm text-fg-muted line-clamp-2 break-words [text-wrap:pretty]">{{ note().body }}</span>
          }
        </button>
        <div class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          @if (showKind()) {
            <app-status-chip size="sm" [tone]="kindTone()" data-note-kind>{{ kindLabel() }}</app-status-chip>
          }
          @if (link(); as l) {
            <a
              class="press inline-flex items-center gap-1 h-[22px] max-w-[12rem] px-2 rounded-full text-xs font-semibold
                     bg-chip-neutral text-fg-soft hover:text-fg
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              [routerLink]="l.route"
              [attr.aria-label]="'Abrir ' + l.label"
              data-note-link
            >
              <span class="truncate">{{ l.label }}</span>
            </a>
          }
          <span class="text-xs text-fg-subtle tabular-nums">{{ meta() }}</span>
        </div>
      </div>
    </div>
  `,
})
export class NoteRow {
  private readonly links = inject(NoteLinksService);
  private readonly access = inject(AccessService);

  readonly note = input.required<NoteDto>();
  /** `yyyy-MM-dd` de hoje (o autor mostra a hora quando a nota é de hoje). */
  readonly today = input.required<string>();
  readonly busy = input(false);
  /** No painel de uma entidade o vínculo é a própria tela: o chip some. */
  readonly showLink = input(true);
  /** Painéis de carro/motorista: só reclamação mostra o tipo. */
  readonly showKind = input(true);

  readonly toggled = output<NoteDto>();
  readonly opened = output<NoteDto>();

  protected readonly checkable = computed(
    () => isCheckable(this.note().kind) && this.access.canChange('NOTES'),
  );
  protected readonly done = computed(() => this.note().status === 'DONE');
  protected readonly kindLabel = computed(() => NOTE_KIND_LABEL[this.note().kind]);
  protected readonly kindTone = computed(() => NOTE_KIND_TONE[this.note().kind]);
  protected readonly meta = computed(() => authorLine(this.note(), this.today()));
  protected readonly checkLabel = computed(() => `Concluir ${this.note().title}`);
  protected readonly link = computed(() => {
    const n = this.note();
    if (!this.showLink() || !n.linkType || !n.linkId) return null;
    return {
      label: n.linkLabel || this.links.labelOf()(n.linkType, n.linkId),
      route: [NOTE_LINK_ROUTE[n.linkType], n.linkId],
    };
  });
}
