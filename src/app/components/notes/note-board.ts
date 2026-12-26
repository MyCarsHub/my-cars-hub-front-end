import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { NgTemplateOutlet } from '@angular/common';

import { recordRights } from '../../services/record-rights';
import { UiNext } from '../../services/ui-next.service';
import { NoteDto } from '../../types/note.types';
import { Icon } from '../core/icon/icon';
import { NoteCard } from './note-card';
import { NoteMenuAction, NoteSteps } from './note-card-menu';
import { DropTarget, MovePlan, inPriorityGroup, planMove, planStep } from './note-move';
import { DragPoint, NoteSwipe } from './note-swipe';

export interface NoteBoardAction {
  readonly note: NoteDto;
  readonly action: NoteMenuAction;
}

export interface NoteBoardMove {
  readonly note: NoteDto;
  readonly plan: MovePlan;
}

const FLAG = 'M5 21V4M5 4h11l-2 4 2 4H5';

/**
 * O mural de cartões: o grupo "Prioridade" em cima (pendentes com prioridade alta, bandeira
 * laranja) e o resto embaixo, em alvenaria. Cada cartão vem no `app-note-swipe` (deslizar,
 * segurar e arrastar, arrastar com o mouse). Enquanto um cartão é arrastado aparecem as zonas
 * de soltar: "Prioridade" no topo e "Arquivar" no rodapé; a linha laranja marca onde ele cai.
 * Quem chama o servidor é a tela: o mural só diz o que o usuário fez.
 */
@Component({
  selector: 'app-note-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, NgTemplateOutlet, NoteCard, NoteSwipe],
  host: { class: 'flex flex-col gap-4' },
  styles: `
    .note-enter { animation: note-in 240ms cubic-bezier(0.32, 0.72, 0, 1) both; animation-delay: calc(min(var(--i), 8) * 40ms); }
    @keyframes note-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    /* Mural em alvenaria: 2 colunas, 3 nas telas bem largas; o vão é o gap-3 do Dashboard. */
    .board { columns: 2; column-gap: 0.75rem; overflow-x: clip; }
    @media (min-width: 1536px) { .board { columns: 3; } }
    /* Onde o cartão arrastado vai cair: uma barra laranja curta acima ou abaixo do alvo. */
    .drop-before::before, .drop-after::after {
      content: ''; position: absolute; left: 0.5rem; right: 0.5rem; height: 4px; border-radius: 9999px;
      background: var(--color-primary-500); z-index: 30;
    }
    .drop-before::before { top: 0.125rem; }
    .drop-after::after { bottom: -0.5rem; }
    .zone-in { animation: zone-in 200ms cubic-bezier(0.32, 0.72, 0, 1) both; }
    @keyframes zone-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
    /* O cartão sob o dedo abre espaço: anda um pouco para longe da linha de soltar. */
    app-note-swipe { transition: translate 200ms cubic-bezier(0.32, 0.72, 0, 1); }
    .drop-before { translate: 0 8px; }
    .drop-after { translate: 0 -8px; }
    /* Visual novo: cartões baixos e largos, da mesma altura em cada linha. */
    :host-context(.ui-next) .board { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0 0.75rem; overflow: visible; }
    @media (min-width: 640px) { :host-context(.ui-next) .board { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (min-width: 1536px) { :host-context(.ui-next) .board { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    :host-context(.ui-next) app-note-swipe { display: flex; flex-direction: column; }
    @media (prefers-reduced-motion: reduce) { .note-enter, .zone-in { animation: none; } app-note-swipe { transition: none; } }
  `,
  template: `
    @if (showPriority()) {
      <section class="flex flex-col gap-1" aria-labelledby="notes-priority-title" data-notes-priority>
        <h3 id="notes-priority-title" class="flex items-center gap-1.5 text-[13px] font-semibold text-fg-muted px-0.5">
          <svg viewBox="0 0 24 24" class="size-3.5 text-primary-500" fill="currentColor" stroke="currentColor" stroke-width="2"
               stroke-linejoin="round" aria-hidden="true"><path [attr.d]="flag" /></svg>
          Prioridade
          @if (next()) {
            <span class="tabular-nums" data-count-priority>{{ high().length }}</span>
          }
        </h3>
        <div class="board" data-drop-priority>
          @for (note of high(); track note.id; let i = $index) {
            <ng-container *ngTemplateOutlet="card; context: { $implicit: note, i: i }" />
          }
        </div>
      </section>
    }

    @if (open().length || showTile()) {
      @if (next() && !archived() && (showPriority() || done().length)) {
        <h3 class="px-0.5 text-sm font-medium text-fg-muted">Depois <span class="tabular-nums">{{ open().length }}</span></h3>
      }
      <div class="board" data-notes-list>
        @for (note of open(); track note.id; let i = $index) {
          <ng-container *ngTemplateOutlet="card; context: { $implicit: note, i: i + high().length }" />
        }
        @if (showTile()) {
          <div class="mb-3 flex flex-col pt-6">
            <button type="button" data-notes-tile (click)="create.emit()"
              class="press flex min-h-28 flex-1 items-center justify-center gap-2 rounded-card border-2 border-dashed border-edge-strong text-base text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-400">
              <app-icon name="plus" [size]="20" /> Nova anotação
            </button>
          </div>
        }
      </div>
    }
    @if (done().length) {
      <h3 class="px-0.5 text-sm font-medium text-fg-muted">Resolvidas <span class="tabular-nums">{{ done().length }}</span></h3>
      <div class="board">
        @for (note of done(); track note.id; let i = $index) {
          <ng-container *ngTemplateOutlet="card; context: { $implicit: note, i: i + high().length + open().length }" />
        }
      </div>
    }

    <ng-template #card let-note let-i="i">
      <app-note-swipe
        class="note-enter mb-3 break-inside-avoid"
        [style.--i]="i"
        [noteId]="note.id"
        [enabled]="can.change() && !archived()"
        [canResolve]="note.status === 'OPEN'"
        [canDrag]="can.change() && note.status === 'OPEN' && !archived()"
        [class.drop-before]="isOver(note.id, 'before')"
        [class.drop-after]="isOver(note.id, 'after')"
        (swipeResolve)="action.emit({ note, action: 'resolve' })"
        (swipeArchive)="action.emit({ note, action: 'archive' })"
        (dragStart)="startDrag(note)"
        (dragMove)="moveDrag($event)"
        (dragEnd)="endDrag($event)"
        (dragCancel)="cancelDrag()"
      >
        <app-note-card
          [note]="note"
          [today]="today()"
          [archived]="archived()"
          [busy]="busy().has(note.id)"
          [steps]="steps().get(note.id) ?? still"
          (opened)="opened.emit($event)"
          (action)="action.emit({ note, action: $event })"
        />
      </app-note-swipe>
    </ng-template>

    @if (dragging() && !showPriority()) {
      <!-- Sem grupo "Prioridade": a zona flutua no topo, fora do fluxo, para a lista não pular do dedo. -->
      <div class="pointer-events-none fixed inset-x-0 z-[90] flex justify-center px-4 top-[calc(1rem+env(safe-area-inset-top))]"
           data-notes-priority>
        <div class="zone-in pointer-events-auto flex h-14 w-full max-w-sm items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold
                    shadow-[0_12px_30px_rgb(0_0_0/0.45)] transition-colors"
             [class]="over()?.kind === 'priority' ? 'bg-primary-500 text-white' : 'bg-surface text-fg'"
             data-drop-priority data-drop-float>
          <svg viewBox="0 0 24 24" class="size-5" fill="currentColor" stroke="currentColor" stroke-width="2"
               stroke-linejoin="round" aria-hidden="true"><path [attr.d]="flag" /></svg>
          Soltar para priorizar
        </div>
      </div>
    }
    @if (dragging()) {
      <div class="pointer-events-none fixed inset-x-0 z-[90] flex justify-center px-4
                  bottom-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div class="zone-in pointer-events-auto flex h-14 w-full max-w-sm items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold
                    shadow-[0_12px_30px_rgb(0_0_0/0.45)] transition-colors"
             [class]="over()?.kind === 'archive' ? 'bg-primary-500 text-white' : 'bg-surface text-fg'"
             data-drop-archive>
          <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
               stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2 2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" /></svg>
          Arquivar
        </div>
      </div>
    }
    <p class="sr-only" aria-live="polite">{{ announce() }}</p>
  `,
})
export class NoteBoard {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly notes = input.required<readonly NoteDto[]>();
  readonly today = input.required<string>();
  readonly busy = input<ReadonlySet<string>>(new Set());
  /** Lista "Arquivadas": sem grupo de prioridade, sem gestos. */
  readonly archived = input(false);

  readonly opened = output<NoteDto>();
  readonly action = output<NoteBoardAction>();
  readonly moved = output<NoteBoardMove>();

  /** O quadro tracejado "Nova anotação" do visual novo. */
  readonly create = output<void>();

  protected readonly next = inject(UiNext).on;
  /** Quem só lê abre o cartão; gestos, menu e "Nova anotação" são de quem muda. */
  protected readonly can = recordRights('NOTES');
  protected readonly flag = FLAG;
  protected readonly still: NoteSteps = { up: false, down: false };
  readonly dragging = signal<NoteDto | null>(null);
  readonly over = signal<DropTarget | null>(null);

  protected readonly high = computed(() => (this.archived() ? [] : this.notes().filter(inPriorityGroup)));
  protected readonly rest = computed(() =>
    this.archived() ? this.notes() : this.notes().filter((n) => !inPriorityGroup(n)),
  );
  /** No visual novo as resolvidas têm a própria seção; no de hoje ficam junto do resto. */
  protected readonly done = computed(() =>
    this.next() && !this.archived() ? this.rest().filter((n) => n.status === 'DONE') : [],
  );
  protected readonly open = computed(() =>
    this.done().length ? this.rest().filter((n) => n.status !== 'DONE') : this.rest(),
  );
  protected readonly showTile = computed(
    () => this.next() && this.can.change() && !this.archived() && this.notes().length > 0,
  );
  /** Onde cada cartão ainda sobe ou desce no grupo (o "Mover" do menu). */
  protected readonly steps = computed(() => {
    const list = this.notes();
    const map = new Map<string, NoteSteps>();
    if (this.archived()) return map;
    for (const n of list) {
      if (n.status !== 'OPEN') continue;
      map.set(n.id, { up: planStep(list, n.id, 'up') !== null, down: planStep(list, n.id, 'down') !== null });
    }
    return map;
  });
  /** O grupo só existe no fluxo com notas prioritárias; vazio, a zona de soltar flutua (sem pular a lista). */
  protected readonly showPriority = computed(() => this.high().length > 0);
  protected readonly announce = computed(() => {
    const d = this.dragging();
    if (!d) return '';
    const o = this.over();
    if (o?.kind === 'archive') return `Soltar arquiva ${d.title}`;
    if (o?.kind === 'priority') return `Soltar prioriza ${d.title}`;
    return `Arrastando ${d.title}`;
  });

  /** Foco de volta ao cartão (depois de concluir), pelo botão que o abre. */
  focusCard(id: string | null): void {
    if (!id) return;
    const slot = Array.from(this.el.nativeElement.querySelectorAll<HTMLElement>('[data-note-slot]')).find(
      (s) => s.getAttribute('data-note-slot') === id,
    );
    slot?.querySelector<HTMLElement>('[data-note-open]')?.focus();
  }

  /** O cartão que ocupa o lugar de um que sai da lista (o seguinte, ou o anterior no fim). */
  neighbourOf(id: string): string | null {
    const list = this.notes();
    const i = list.findIndex((n) => n.id === id);
    if (i < 0) return null;
    return list[i + 1]?.id ?? list[i - 1]?.id ?? null;
  }

  protected isOver(id: string, place: 'before' | 'after'): boolean {
    const o = this.over();
    return o?.kind === 'card' && o.id === id && o.place === place;
  }

  protected startDrag(note: NoteDto): void {
    this.dragging.set(note);
    this.over.set(null);
  }

  protected moveDrag(p: DragPoint): void {
    const d = this.dragging();
    if (d) this.over.set(this.hitTest(p, d.id));
  }

  protected endDrag(p: DragPoint): void {
    const d = this.dragging();
    const target = d ? this.hitTest(p, d.id) : null;
    this.cancelDrag();
    if (!d || !target) return;
    if (target.kind === 'archive') {
      this.action.emit({ note: d, action: 'archive' });
      return;
    }
    const plan = planMove(this.notes(), d.id, target);
    if (plan) this.moved.emit({ note: d, plan });
  }

  protected cancelDrag(): void {
    this.dragging.set(null);
    this.over.set(null);
  }

  /** Zona de arquivar, zona de prioridade vazia, ou o cartão sob o ponteiro (metade de cima = antes). */
  hitTest(p: DragPoint, draggedId: string): DropTarget | null {
    const root = this.el.nativeElement;
    const inside = (el: Element | null): boolean => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
    };
    if (inside(root.querySelector('[data-drop-archive]'))) return { kind: 'archive' };
    // A zona flutuante de prioridade fica por cima dos cartões: ganha deles.
    if (inside(root.querySelector('[data-drop-float]'))) return { kind: 'priority' };
    for (const slot of Array.from(root.querySelectorAll<HTMLElement>('[data-note-slot]'))) {
      const id = slot.getAttribute('data-note-slot');
      if (!id || id === draggedId) continue;
      // O alvo já abriu espaço (translate): mede o lugar sem o desvio, senão a linha pisca na borda.
      const r = slot.getBoundingClientRect();
      if (p.x < r.left || p.x > r.right) continue;
      const top = r.top - this.nudgeOf(slot);
      if (p.y < top || p.y > top + r.height) continue;
      return { kind: 'card', id, place: p.y < top + r.height / 2 ? 'before' : 'after' };
    }
    if (inside(root.querySelector('section[data-notes-priority]'))) return { kind: 'priority' };
    return null;
  }

  /** O deslocamento vertical que o cartão tem agora (inclusive no meio da transição de abrir espaço). */
  private nudgeOf(slot: HTMLElement): number {
    const view = slot.ownerDocument.defaultView;
    const value = view?.getComputedStyle(slot).translate ?? '';
    const parts = value.trim().split(/\s+/);
    const y = parts.length > 1 ? Number.parseFloat(parts[1]) : 0;
    return Number.isFinite(y) ? y : 0;
  }
}
