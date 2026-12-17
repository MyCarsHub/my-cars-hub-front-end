import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { NoteLinksService } from '../../services/note-links.service';
import { NOTE_KIND_LABEL, NOTE_LINK_ROUTE, NoteDto, NoteLinkType } from '../../types/note.types';
import { formatDayMonth, formatTime, parseServerTime } from '../../utils/server-time';
import { addDays } from '../calendar-field/calendar-math';
import { INK, NOTE_PAINT } from './note-paint';

const SHORT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const SHORT_WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** "Hoje", "Amanhã", "Ontem" ou "Qua, 16 dez"; "Sem dia" sem data. */
export function shortDay(iso: string | null, today: string): string {
  if (!iso) return 'Sem dia';
  if (iso === today) return 'Hoje';
  if (iso === addDays(today, 1)) return 'Amanhã';
  if (iso === addDays(today, -1)) return 'Ontem';
  const [y, m, d] = iso.split('-').map(Number);
  return `${SHORT_WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${SHORT_MONTHS[m - 1]}`;
}

/** Ícone (traço) de cada vínculo. */
const LINK_ICON: Record<NoteLinkType, string> = {
  VEHICLE: 'M7 17a2 2 0 1 0-4 0 2 2 0 1 0 4 0M21 17a2 2 0 1 0-4 0 2 2 0 1 0 4 0M5 17H3v-6l2-5h9l4 5h1a2 2 0 0 1 2 2v4h-2m-4 0H9m-6-6h15m-6 0V6',
  RENTAL: 'M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h6',
  INSPECTION: 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2zM9 14l2 2 4-4',
  DRIVER: 'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2',
  OWNER: 'M5 12H3l9-9 9 9h-2M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6',
};

const ACTION_ICON = {
  check: 'M5 12l5 5 10-10',
  pen: 'M4 20h4L18.5 9.5a2.83 2.83 0 1 0-4-4L4 16v4M13.5 6.5l4 4',
  open: 'M17 7L7 17M8 7h9v9',
};

type Action = 'toggle' | 'edit' | 'open';

/**
 * Uma anotação como pasta pintada (canvas AnotCel/AnotDesk): a aba com o tipo, o título, o começo
 * do texto, o vínculo como etiqueta e, embaixo, o dia (com "Atrasada" quando passou) e a ação
 * redonda: Tarefa conclui, Anotação edita, Reclamação abre.
 *
 * O cartão inteiro abre o detalhe (o botão do título se estica por cima dele); a ação e o vínculo
 * ficam por cima, com alvo de 44px. Ao concluir, a tinta escorre para a superfície neutra, a aba
 * vira "Feita", o título ganha um risco que se desenha e o visto pula, como nos Lembretes do iOS.
 * Movimento reduzido: troca direta.
 */
@Component({
  selector: 'app-note-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: { class: 'block pt-[1.375rem]' },
  template: `
    <article
      class="card group relative flex flex-col gap-2.5 rounded-[1.125rem] rounded-tl-none p-3.5 pb-3 lg:gap-3 lg:p-4 lg:pb-3.5"
      [class]="surface()"
      [class.is-done]="done()"
      [style.--paint]="paintVar()"
      [attr.data-done]="done() ? '' : null"
      [attr.data-kind]="note().kind"
      data-note-card
    >
      <span class="tab absolute left-0 -top-[1.375rem] flex h-[1.375rem] items-center rounded-t-[0.625rem] px-3 lg:px-3.5 text-[11px] font-bold"
            [class]="surface()" data-note-kind>{{ tabLabel() }}</span>

      <button
        type="button"
        class="stretch text-left rounded-lg focus:outline-none"
        [attr.aria-label]="'Abrir ' + note().title"
        data-note-open
        (click)="opened.emit(note())"
      >
        <h3 class="font-display text-[15px] lg:text-[17px] leading-[1.25] font-semibold tracking-[-0.015em] [text-wrap:balance] break-words">
          <span class="strike">{{ note().title }}</span>
        </h3>
      </button>

      @if (note().body) {
        <p class="text-[13px] lg:text-sm leading-[1.45] line-clamp-4 break-words [text-wrap:pretty]"
           [class]="done() ? 'text-fg-subtle' : 'text-note-ink-soft'">{{ note().body }}</p>
      }

      @if (link(); as l) {
        <a
          class="press relative z-10 self-start inline-flex max-w-full items-center gap-1.5 h-[1.625rem] lg:h-7 px-2.5 rounded-lg
                 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400
                 before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']"
          [class]="done() ? 'bg-fg/5 text-fg-subtle' : 'bg-note-ink/10 text-note-ink hover:bg-note-ink/15'"
          [routerLink]="l.route"
          [attr.aria-label]="'Abrir ' + l.label"
          data-note-link
        >
          <svg viewBox="0 0 24 24" class="size-[0.8125rem] lg:size-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="l.icon" /></svg>
          <span class="truncate">{{ l.label }}</span>
        </a>
      }

      <div class="mt-0.5 flex items-end justify-between gap-2">
        <span class="flex min-w-0 flex-col gap-1 text-xs font-semibold" [class]="done() ? 'text-fg-subtle' : 'text-note-ink-soft'">
          @if (late()) {
            <span class="self-start inline-flex h-5 items-center rounded-md bg-note-ink px-[7px] text-[11px] font-bold text-note-complaint" data-note-late>Atrasada</span>
          }
          <span class="truncate tabular-nums" data-note-day>{{ day() }}</span>
        </span>
        <button
          type="button"
          class="act relative z-10 size-[2.125rem] lg:size-9 shrink-0 rounded-full grid place-items-center
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
          [class]="done() ? 'bg-canvas text-note-task' : 'bg-note-ink text-white'"
          [class.pop]="popped()"
          [attr.role]="action() === 'toggle' ? 'checkbox' : null"
          [attr.aria-checked]="action() === 'toggle' ? done() : null"
          [attr.aria-label]="actionLabel()"
          [attr.aria-busy]="busy() ? true : null"
          [disabled]="busy()"
          data-note-action
          (click)="act()"
        >
          <svg viewBox="0 0 24 24" class="size-4 lg:size-[1.0625rem]" fill="none" stroke="currentColor" stroke-width="2.2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="actionIcon()" /></svg>
        </button>
      </div>
    </article>
  `,
  styles: `
    .card {
      transition-property: background-color, color, transform;
      transition-duration: 450ms, 300ms, 160ms;
      transition-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
    }
    .tab { transition: background-color 450ms cubic-bezier(0.32, 0.72, 0, 1); }
    /* Canto côncavo entre a aba e o corpo da pasta, na cor do cartão. */
    .tab::after {
      content: ''; position: absolute; left: 100%; bottom: 0; width: 12px; height: 12px;
      background: radial-gradient(circle at 100% 0, transparent 11.5px, var(--paint) 12px);
    }
    .card:active:not(:has([data-note-action]:active, [data-note-link]:active)) { transform: scale(0.98); }
    @media (hover: hover) and (pointer: fine) { .card:hover { transform: translateY(-2px); } }
    /* O botão do título cobre o cartão inteiro: um toque em qualquer lugar abre o detalhe. */
    .stretch::after { content: ''; position: absolute; inset: 0; border-radius: inherit; }
    .stretch:focus-visible::after { box-shadow: 0 0 0 2px var(--color-primary-400); }
    /* Alvo de 44px em volta do botão redondo. */
    .act::before { content: ''; position: absolute; inset: -5px; }
    .act { transition: transform 160ms cubic-bezier(0.32, 0.72, 0, 1), background-color 300ms ease; }
    .act:active:not(:disabled) { transform: scale(0.92); }
    .act.pop { animation: act-pop 380ms cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes act-pop { 0% { transform: scale(0.8); } 55% { transform: scale(1.15); } 100% { transform: scale(1); } }
    /* Risco que se desenha da esquerda para a direita, linha a linha. */
    .strike {
      background-image: linear-gradient(currentColor, currentColor);
      background-repeat: no-repeat;
      background-position: 0 58%;
      background-size: 0% 1.5px;
      box-decoration-break: clone;
      -webkit-box-decoration-break: clone;
      transition: background-size 380ms 120ms cubic-bezier(0.65, 0, 0.35, 1);
    }
    .is-done .strike { background-size: 100% 1.5px; }
    @media (prefers-reduced-motion: reduce) {
      .card, .tab, .strike, .act { transition: none; }
      .card:hover, .card:active { transform: none; }
      .act.pop { animation: none; }
    }
  `,
})
export class NoteCard {
  private readonly links = inject(NoteLinksService);

  readonly note = input.required<NoteDto>();
  /** `yyyy-MM-dd` de hoje no fuso do negócio. */
  readonly today = input.required<string>();
  readonly busy = input(false);

  readonly toggled = output<NoteDto>();
  readonly opened = output<NoteDto>();
  readonly edit = output<NoteDto>();

  /** Só pula o visto que o usuário marcou agora: o mural que abre com notas feitas não "pula". */
  protected readonly popped = signal(false);

  protected readonly done = computed(() => this.note().status === 'DONE');
  /** Feita sempre desmarca; aberta, cada tipo tem a sua ação (canvas). */
  protected readonly action = computed<Action>(() => {
    if (this.done()) return 'toggle';
    const k = this.note().kind;
    return k === 'TASK' ? 'toggle' : k === 'NOTE' ? 'edit' : 'open';
  });
  protected readonly tabLabel = computed(() => (this.done() ? 'Feita' : NOTE_KIND_LABEL[this.note().kind]));
  protected readonly surface = computed(() =>
    this.done() ? 'bg-surface text-fg-subtle' : `${NOTE_PAINT[this.note().kind]} ${INK}`,
  );
  protected readonly paintVar = computed(() => {
    if (this.done()) return 'var(--color-surface)';
    const k = this.note().kind;
    return `var(--color-note-${k === 'TASK' ? 'task' : k === 'NOTE' ? 'note' : 'complaint'})`;
  });
  protected readonly late = computed(() => {
    const n = this.note();
    return n.status === 'OPEN' && !!n.dueDate && n.dueDate < this.today();
  });
  protected readonly day = computed(() => {
    const n = this.note();
    if (n.status !== 'DONE') return shortDay(n.dueDate, this.today());
    const at = parseServerTime(n.doneAt);
    if (!at) return 'Feita';
    const [, m, d] = this.today().split('-');
    return formatDayMonth(at) === `${d}/${m}` ? `Feita hoje, ${formatTime(at)}` : `Feita em ${formatDayMonth(at)}`;
  });
  protected readonly actionIcon = computed(() => {
    const a = this.action();
    return a === 'toggle' ? ACTION_ICON.check : a === 'edit' ? ACTION_ICON.pen : ACTION_ICON.open;
  });
  protected readonly actionLabel = computed(() => {
    const t = this.note().title;
    if (this.done()) return `Desmarcar: ${t}`;
    const a = this.action();
    return a === 'toggle' ? `Marcar como feita: ${t}` : a === 'edit' ? `Editar: ${t}` : `Abrir reclamação: ${t}`;
  });
  protected readonly link = computed(() => {
    const n = this.note();
    if (!n.linkType || !n.linkId) return null;
    return {
      label: n.linkLabel || this.links.labelOf()(n.linkType, n.linkId),
      route: [NOTE_LINK_ROUTE[n.linkType], n.linkId],
      icon: LINK_ICON[n.linkType],
    };
  });

  protected act(): void {
    const a = this.action();
    if (a === 'toggle') {
      this.popped.set(true);
      this.toggled.emit(this.note());
    } else if (a === 'edit') {
      this.edit.emit(this.note());
    } else {
      this.opened.emit(this.note());
    }
  }
}
