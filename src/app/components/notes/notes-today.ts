import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { NoteLinksService } from '../../services/note-links.service';
import { recordRights } from '../../services/record-rights';
import { PageCard } from '../core/page-card/page-card';
import { NoteDto, isCheckable } from '../../types/note.types';

/**
 * "Para hoje" (canvas AnotDesk, ao lado do calendário no computador), no \`app-page-card\` das
 * outras páginas: as tarefas e reclamações de hoje como caixinhas de marcar de verdade. Só a
 * caixinha conclui (o mesmo concluir otimista do mural, alvo de 44px); o título abre o detalhe.
 */
@Component({
  selector: 'app-notes-today',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard],
  host: { class: 'block min-w-0' },
  template: `
    <app-page-card title="Para hoje">
      <span cardActions class="text-xs text-fg-muted tabular-nums" data-today-count>{{ countLine() }}</span>
      <div class="px-4 pb-4 sm:px-6">
        @if (items().length === 0) {
          <p class="text-sm text-fg-subtle" data-today-empty>Nenhuma tarefa para hoje.</p>
        } @else {
          <ul class="flex flex-col gap-1">
            @for (n of items(); track n.id) {
              <li class="flex items-start gap-1" [class.is-done]="n.status === 'DONE'" data-today-item>
                @if (can.change()) {
                  <!-- O rótulo só embrulha a caixinha: os 44px inteiros marcam; o título é outro botão. -->
                  <label class="relative -ml-3 size-11 shrink-0 grid cursor-pointer place-items-center">
                    <input
                      type="checkbox"
                      class="box peer size-5 cursor-pointer appearance-none rounded-md ring-[1.5px] ring-inset ring-rule-contrast
                             checked:bg-success-100 checked:ring-0 disabled:opacity-60
                             focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                      [checked]="n.status === 'DONE'"
                      [disabled]="busy().has(n.id)"
                      [attr.aria-label]="(n.status === 'DONE' ? 'Desmarcar: ' : 'Marcar como feita: ') + n.title"
                      data-today-check
                      (change)="toggled.emit(n)"
                    />
                    <svg class="tick pointer-events-none absolute size-3.5 text-success-900 opacity-0 peer-checked:opacity-100" viewBox="0 0 24 24"
                         fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M5 12l5 5 10-10" />
                    </svg>
                  </label>
                }
                <button
                  type="button"
                  class="min-w-0 flex-1 min-h-11 py-1 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                  data-today-open
                  (click)="opened.emit(n)"
                >
                  <span class="block text-sm font-semibold leading-snug break-words line-clamp-2"
                        [class]="n.status === 'DONE' ? 'text-fg-subtle line-through' : 'text-fg'">{{ n.title }}</span>
                  <span class="mt-0.5 block truncate text-xs text-fg-subtle">{{ meta(n) }}</span>
                </button>
              </li>
            }
          </ul>
        }
      </div>
    </app-page-card>
  `,
  styles: `
    .box { transition: background-color 160ms ease, box-shadow 160ms ease; }
    .tick { transition: opacity 160ms ease; }
    @media (prefers-reduced-motion: reduce) { .box, .tick { transition: none; } }
  `,
})
export class NotesToday {
  private readonly links = inject(NoteLinksService);
  protected readonly can = recordRights('NOTES');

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
    // Sem a caixinha, a situação vai em palavras.
    const done = !this.can.change() && n.status === 'DONE' ? 'feita' : '';
    return [kind, done, link].filter(Boolean).join(' · ');
  }
}
