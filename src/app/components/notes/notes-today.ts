import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { NoteLinksService } from '../../services/note-links.service';
import { NoteDto, isCheckable } from '../../types/note.types';

/**
 * "Para hoje" (canvas AnotDesk, ao lado do calendário no computador): as tarefas e reclamações
 * de hoje como uma lista de caixinhas de marcar de verdade. Marcar conclui na hora (o mesmo
 * concluir otimista do mural); o título abre o detalhe.
 */
@Component({
  selector: 'app-notes-today',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-3.5 rounded-[1.125rem] bg-surface p-[1.125rem]' },
  template: `
    <div class="flex items-baseline justify-between gap-2">
      <h2 class="font-display text-base font-semibold text-fg">Para hoje</h2>
      <span class="text-xs text-fg-muted tabular-nums" data-today-count>{{ countLine() }}</span>
    </div>
    @if (items().length === 0) {
      <p class="text-sm text-fg-subtle" data-today-empty>Nenhuma tarefa para hoje.</p>
    } @else {
      <ul class="flex flex-col gap-1">
        @for (n of items(); track n.id) {
          <li class="flex items-start gap-3" [class.is-done]="n.status === 'DONE'" data-today-item>
            <span class="relative mt-px size-11 -m-[0.6875rem] shrink-0 grid place-items-center">
              <input
                type="checkbox"
                class="box peer size-[1.375rem] cursor-pointer appearance-none rounded-[7px] ring-[1.5px] ring-inset ring-fg-faint
                       checked:bg-note-task checked:ring-0 disabled:opacity-60
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                [id]="'hoje-' + n.id"
                [checked]="n.status === 'DONE'"
                [disabled]="busy().has(n.id)"
                (change)="toggled.emit(n)"
              />
              <svg class="tick pointer-events-none absolute size-3.5 text-note-ink opacity-0 peer-checked:opacity-100" viewBox="0 0 24 24"
                   fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 12l5 5 10-10" />
              </svg>
            </span>
            <span class="min-w-0 flex-1 py-1">
              <label class="block cursor-pointer text-sm font-semibold leading-snug break-words"
                     [class]="n.status === 'DONE' ? 'text-fg-subtle line-through' : 'text-fg'"
                     [for]="'hoje-' + n.id">{{ n.title }}</label>
              <button type="button"
                      class="mt-0.5 block max-w-full truncate rounded text-left text-xs text-fg-subtle hover:text-fg-soft
                             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                      [attr.aria-label]="'Abrir ' + n.title"
                      (click)="opened.emit(n)">{{ meta(n) }}</button>
            </span>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    .box { transition: background-color 160ms ease, box-shadow 160ms ease; }
    .tick { transition: opacity 160ms ease; }
    @media (prefers-reduced-motion: reduce) { .box, .tick { transition: none; } }
  `,
})
export class NotesToday {
  private readonly links = inject(NoteLinksService);

  readonly notes = input<readonly NoteDto[]>([]);
  readonly busy = input<ReadonlySet<string>>(new Set());

  readonly toggled = output<NoteDto>();
  readonly opened = output<NoteDto>();

  protected readonly items = computed(() => this.notes().filter((n) => isCheckable(n.kind)));
  protected readonly countLine = computed(() => {
    const all = this.items();
    if (all.length === 0) return '';
    const done = all.filter((n) => n.status === 'DONE').length;
    return `${done} de ${all.length} ${done === 1 ? 'feita' : 'feitas'}`;
  });

  protected meta(n: NoteDto): string {
    const kind = n.kind === 'COMPLAINT' ? 'Reclamação' : 'Tarefa';
    const link = n.linkType && n.linkId ? n.linkLabel || this.links.labelOf()(n.linkType, n.linkId) : '';
    return [kind, link].filter(Boolean).join(' · ');
  }
}
