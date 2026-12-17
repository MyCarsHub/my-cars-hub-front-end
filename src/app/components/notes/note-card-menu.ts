import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { NoteDto, isHigh } from '../../types/note.types';
import { ActionsMenu } from '../core/actions-menu/actions-menu';

/** O que o menu do cartão pede para a tela fazer. */
export type NoteMenuAction =
  | 'resolve'
  | 'reopen'
  | 'prioritize'
  | 'unprioritize'
  | 'moveUp'
  | 'moveDown'
  | 'edit'
  | 'archive'
  | 'unarchive';

/** Para onde o cartão ainda pode subir ou descer dentro do grupo dele. */
export interface NoteSteps {
  readonly up: boolean;
  readonly down: boolean;
}

const NO_STEPS: NoteSteps = { up: false, down: false };

interface MenuItem {
  readonly action: NoteMenuAction;
  readonly label: string;
  readonly hint: string;
  readonly icon: string;
}

const ICON: Record<NoteMenuAction, string> = {
  resolve: 'M5 12l5 5 10-10',
  reopen: 'M9 14l-4-4 4-4M5 10h11a4 4 0 1 1 0 8h-1',
  prioritize: 'M5 21V4M5 4h11l-2 4 2 4H5',
  unprioritize: 'M5 21V4M5 4h11l-2 4 2 4H5M3 3l18 18',
  moveUp: 'M12 19V5M6 11l6-6 6 6',
  moveDown: 'M12 5v14M6 13l6 6 6-6',
  edit: 'M4 20h4L18.5 9.5a2.83 2.83 0 1 0-4-4L4 16v4M13.5 6.5l4 4',
  archive: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2 2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4',
  unarchive: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2 2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M12 17v-6M9.5 13.5L12 11l2.5 2.5',
};

function item(action: NoteMenuAction, label: string, hint: string): MenuItem {
  return { action, label, hint, icon: ICON[action] };
}

/**
 * Itens de cada situação: tudo o que o gesto faz também está aqui, para o teclado (o arrastar
 * vira "Mover para cima/baixo", uma posição dentro do grupo).
 */
export function menuItems(note: NoteDto, archived: boolean, steps: NoteSteps = NO_STEPS): readonly MenuItem[] {
  if (archived) return [item('unarchive', 'Desarquivar', 'Volta para o topo da lista')];
  if (note.status === 'DONE') {
    return [
      item('reopen', 'Reabrir', 'Volta a ser pendente'),
      item('archive', 'Arquivar', 'Sai da lista, fica em Arquivadas'),
    ];
  }
  return [
    item('resolve', 'Concluir', 'Conte como foi resolvido'),
    isHigh(note)
      ? item('unprioritize', 'Tirar prioridade', 'Volta para a lista do dia')
      : item('prioritize', 'Priorizar', 'Sobe para o grupo Prioridade'),
    ...(steps.up ? [item('moveUp', 'Mover para cima', 'Uma posição acima no grupo')] : []),
    ...(steps.down ? [item('moveDown', 'Mover para baixo', 'Uma posição abaixo no grupo')] : []),
    item('edit', 'Editar', 'Título, texto, dia e vínculo'),
    item('archive', 'Arquivar', 'Sai da lista, fica em Arquivadas'),
  ];
}

/**
 * O "três pontinhos" do cartão (canvas AnotConcluir): o `app-actions-menu` de sempre, com o
 * gatilho na tinta do cartão. Cobre todas as ações do arrastar e do deslizar, pelo teclado.
 */
@Component({
  selector: 'app-note-card-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu],
  host: { class: 'relative z-10 inline-flex' },
  template: `
    <app-actions-menu
      [label]="'Ações: ' + note().title"
      [menuWidth]="232"
      [pop]="true"
      [class]="painted() ? '[&_button[aria-haspopup]]:text-neutral-900 [&_button[aria-haspopup]]:hover:bg-neutral-900/10' : ''"
      data-note-menu
    >
      @for (i of items(); track i.action) {
        <button
          type="button"
          role="menuitem"
          class="w-full flex items-center gap-3 px-4 min-h-12 text-left text-[15px] font-medium text-fg hover:bg-surface-sunken
                 focus:outline-none focus-visible:bg-surface-sunken"
          [attr.data-note-menu-item]="i.action"
          (click)="picked.emit(i.action)"
        >
          <svg viewBox="0 0 24 24" class="size-5 shrink-0 text-fg-muted" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="i.icon" /></svg>
          <span class="flex flex-col py-2">
            {{ i.label }}
            <small class="text-xs font-normal text-fg-subtle">{{ i.hint }}</small>
          </span>
        </button>
      }
    </app-actions-menu>
  `,
})
export class NoteCardMenu {
  readonly note = input.required<NoteDto>();
  /** Lista de arquivadas: só "Desarquivar". */
  readonly archived = input(false);
  readonly steps = input<NoteSteps>(NO_STEPS);
  readonly picked = output<NoteMenuAction>();

  protected readonly items = computed(() => menuItems(this.note(), this.archived(), this.steps()));
  /** Cartão pintado pede o gatilho escuro; a nota feita é superfície neutra. */
  protected readonly painted = computed(() => this.note().status === 'OPEN' && !this.archived());
}
