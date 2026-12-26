import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { NoteLinksService } from '../../services/note-links.service';
import { recordRights } from '../../services/record-rights';
import { UiNext } from '../../services/ui-next.service';
import { NOTE_KIND_LABEL, NOTE_LINK_ROUTE, NoteDto, NoteLinkType, isHigh, isResolved } from '../../types/note.types';
import { formatDayMonth, formatTime, parseServerTime } from '../../utils/server-time';
import { addDays } from '../calendar-field/calendar-math';
import { NoteCardMenu, NoteMenuAction, NoteSteps } from './note-card-menu';
import { INK, INK_SOFT, NOTE_PAINT, NOTE_PAINT_VAR } from './note-paint';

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
  unarchive: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2 2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M12 17v-6M9.5 13.5L12 11l2.5 2.5',
};
const FLAG = 'M5 21V4M5 4h11l-2 4 2 4H5';

/**
 * Uma anotação como pasta pintada (canvas AnotCel/AnotDesk/AnotConcluir): a aba com o tipo, a
 * bandeira laranja da prioridade, o título, o começo do texto, o vínculo como etiqueta e, embaixo,
 * o dia (com "Atrasada" quando passou), o menu de ações e a ação redonda "Concluir", que abre a
 * folha da conclusão.
 *
 * O cartão inteiro abre o detalhe (o botão do título se estica por cima dele); a ação, o menu e o
 * vínculo ficam por cima, com alvo de 44px. Resolvida, a tinta escorre para a superfície neutra,
 * ganha o chip verde "Resolvida" e a conclusão aparece. Feita sem conclusão (antes da conclusão
 * existir) mantém a aba "Feita" e o risco. Na lista de arquivadas a ação redonda desarquiva.
 * Movimento reduzido: troca direta.
 */
@Component({
  selector: 'app-note-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, NoteCardMenu],
  host: { class: 'block pt-6' },
  template: `
    <article
      class="card group relative flex flex-col gap-3 rounded-2xl rounded-tl-none p-4"
      [class]="surface()"
      [class.is-done]="struck()"
      [style.--paint]="paintVar()"
      [attr.data-done]="done() ? '' : null"
      [attr.data-kind]="note().kind"
      [attr.data-resolved]="resolved() ? '' : null"
      [attr.data-priority]="high() ? '' : null"
      data-note-card
    >
      <span class="tab absolute left-0 -top-6 flex h-6 items-center rounded-t-xl px-3 text-[11px] font-bold"
            [class]="surface()" data-note-kind>{{ tabLabel() }}</span>

      @if (resolved() || high()) {
        <span class="flex flex-wrap gap-1.5">
          @if (resolved()) {
            <span class="concl-in inline-flex h-6 items-center gap-1 rounded-lg bg-success-100 px-2 text-xs font-bold text-success-900"
                  data-note-resolved-chip>
              <svg viewBox="0 0 24 24" class="size-3" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"
                   stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 10-10" /></svg>
              Resolvida
            </span>
          }
          @if (high()) {
            <span class="inline-flex h-6 items-center gap-1 rounded-lg bg-primary-500 px-2 text-xs font-bold text-white" data-note-flag>
              <svg viewBox="0 0 24 24" class="size-3" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"
                   aria-hidden="true"><path [attr.d]="flag" /></svg>
              Prioridade
            </span>
          }
        </span>
      }

      <h3 class="font-display text-[15px] lg:text-[17px] leading-[1.25] font-semibold tracking-[-0.015em] [text-wrap:balance] break-words">
        <button
          type="button"
          class="stretch block w-full text-left rounded-lg focus:outline-none"
          [attr.aria-label]="'Abrir ' + note().title"
          data-note-open
          (click)="opened.emit(note())"
        >
          <span class="block line-clamp-3"><span class="strike">{{ note().title }}</span></span>
        </button>
      </h3>

      @if (note().body) {
        <p class="text-[13px] lg:text-sm leading-[1.45] line-clamp-4 break-words [text-wrap:pretty]"
           [class]="done() ? 'text-fg-subtle' : inkSoft">{{ note().body }}</p>
      }

      @if (resolved()) {
        <div class="concl-in flex flex-col gap-1" data-note-conclusion>
          <small class="text-[11px] font-semibold text-fg-subtle">Como foi resolvido</small>
          <p class="text-[13px] lg:text-sm leading-[1.45] text-fg-body line-clamp-4 break-words [text-wrap:pretty]">{{ note().resolution }}</p>
        </div>
      }

      @if (link(); as l) {
        <a
          class="press relative z-10 self-start inline-flex max-w-full items-center gap-1.5 h-7 px-2.5 rounded-lg
                 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400
                 before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']"
          [class]="done() ? 'bg-fg/5 text-fg-subtle' : 'bg-neutral-900/10 text-neutral-900 hover:bg-neutral-900/15'"
          [routerLink]="l.route"
          [attr.aria-label]="'Abrir ' + l.label"
          data-note-link
        >
          <svg viewBox="0 0 24 24" class="size-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="l.icon" /></svg>
          <span class="truncate">{{ l.label }}</span>
        </a>
      }

      <div class="mt-auto flex items-end justify-between gap-2">
        <span class="flex min-w-0 flex-col gap-1 text-xs font-semibold" [class]="done() ? 'text-fg-subtle' : inkSoft">
          @if (late()) {
            <span class="self-start inline-flex h-5 items-center rounded-md bg-neutral-900 px-2 text-[11px] font-bold text-brand-soft" data-note-late>Atrasada</span>
          }
          <span class="truncate tabular-nums" data-note-day>{{ footer() }}</span>
        </span>
        <span class="flex shrink-0 items-center gap-1">
          @if (can.change() && !archived()) {
            <app-note-card-menu [note]="note()" [steps]="steps()" (picked)="action.emit($event)" />
          }
          @if (roundAction(); as r) {
            <button
              type="button"
              class="act relative z-10 size-9 shrink-0 rounded-full grid place-items-center
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
              [class]="done() ? 'bg-canvas text-fg' : 'bg-neutral-900 text-white'"
              [attr.aria-label]="r.label"
              [attr.aria-busy]="busy() ? true : null"
              [disabled]="busy()"
              data-note-action
              (click)="action.emit(r.action)"
            >
              <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2.2"
                   stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="r.icon" /></svg>
            </button>
          }
        </span>
      </div>

      @if (can.change() && archived()) {
        <button
          type="button"
          class="press relative z-10 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2"
          [class]="done() ? 'bg-canvas text-fg' : 'bg-neutral-900 text-white'"
          [attr.aria-label]="'Desarquivar: ' + note().title"
          [attr.aria-busy]="busy() ? true : null"
          [disabled]="busy()"
          data-note-action
          data-note-unarchive
          (click)="action.emit('unarchive')"
        >
          <svg viewBox="0 0 24 24" class="size-4" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="unarchiveIcon" /></svg>
          Desarquivar
        </button>
      }
    </article>
  `,
  styles: `
    .card {
      transition-property: background-color, color, transform;
      transition-duration: 250ms, 200ms, 160ms;
      transition-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
    }
    .tab { transition: background-color 250ms cubic-bezier(0.32, 0.72, 0, 1); }
    /* Canto côncavo entre a aba e o corpo da pasta, na cor do cartão. */
    .tab::after {
      content: ''; position: absolute; left: 100%; bottom: 0; width: 12px; height: 12px;
      background: radial-gradient(circle at 100% 0, transparent 11.5px, var(--paint) 12px);
    }
    .card:active:not(:has([data-note-action]:active, [data-note-link]:active, [data-note-menu] :active)) { transform: scale(0.98); }
    @media (hover: hover) and (pointer: fine) { .card:hover { transform: translateY(-2px); } }
    /* O botão do título cobre o cartão inteiro: um toque em qualquer lugar abre o detalhe. */
    .stretch::after { content: ''; position: absolute; inset: 0; border-radius: inherit; }
    .stretch:focus-visible::after { box-shadow: 0 0 0 2px var(--color-primary-400); }
    /* Alvo de 44px em volta do botão redondo de 36px. */
    .act::before { content: ''; position: absolute; inset: -4px; }
    .act { transition: transform 160ms cubic-bezier(0.32, 0.72, 0, 1), background-color 200ms ease; }
    .act:active:not(:disabled) { transform: scale(0.92); }
    /* A conclusão e o chip "Resolvida" entram depois da tinta escorrer. */
    .concl-in { animation: concl-in 280ms 120ms cubic-bezier(0.32, 0.72, 0, 1) both; }
    @keyframes concl-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
    /* Risco que se desenha da esquerda para a direita, linha a linha. */
    .strike {
      background-image: linear-gradient(currentColor, currentColor);
      background-repeat: no-repeat;
      background-position: 0 58%;
      background-size: 0% 1.5px;
      box-decoration-break: clone;
      -webkit-box-decoration-break: clone;
      transition: background-size 300ms 100ms cubic-bezier(0.65, 0, 0.35, 1);
    }
    .is-done .strike { background-size: 100% 1.5px; }
    :host-context(.ui-next) { display: flex; flex: 1; flex-direction: column; }
    :host-context(.ui-next) .card { flex: 1; }
    @media (prefers-reduced-motion: reduce) {
      .card, .tab, .strike, .act { transition: none; }
      .card:hover, .card:active { transform: none; }
      .concl-in { animation: none; }
    }
  `,
})
export class NoteCard {
  private readonly links = inject(NoteLinksService);

  protected readonly next = inject(UiNext).on;
  protected readonly can = recordRights('NOTES');

  readonly note = input.required<NoteDto>();
  /** `yyyy-MM-dd` de hoje no fuso do negócio. */
  readonly today = input.required<string>();
  readonly busy = input(false);
  /** Cartão da lista "Arquivadas": a ação redonda desarquiva e o menu some. */
  readonly archived = input(false);
  /** "Mover para cima/baixo" no menu: onde ainda há vizinho no grupo. */
  readonly steps = input<NoteSteps>({ up: false, down: false });

  readonly opened = output<NoteDto>();
  /** Ação redonda ou item do menu; a tela decide o que fazer com a nota. */
  readonly action = output<NoteMenuAction>();

  protected readonly flag = FLAG;
  protected readonly unarchiveIcon = ACTION_ICON.unarchive;
  protected readonly done = computed(() => this.note().status === 'DONE');
  protected readonly resolved = computed(() => isResolved(this.note()));
  /** O risco no título só na feita sem conclusão; a resolvida mostra a conclusão. */
  protected readonly struck = computed(() => this.done() && !this.resolved());
  /** A bandeira é das pendentes: feita ou arquivada já saiu do grupo "Prioridade". */
  protected readonly high = computed(() => isHigh(this.note()) && !this.done() && !this.archived());
  protected readonly tabLabel = computed(() => (this.struck() ? 'Feita' : NOTE_KIND_LABEL[this.note().kind]));
  protected readonly surface = computed(() => {
    if (this.resolved()) return 'bg-surface text-fg';
    return this.done() ? 'bg-surface text-fg-subtle' : `${NOTE_PAINT[this.note().kind]} ${INK}`;
  });
  protected readonly inkSoft = INK_SOFT;
  protected readonly paintVar = computed(() =>
    this.done() ? 'var(--color-surface)' : NOTE_PAINT_VAR[this.note().kind],
  );
  protected readonly late = computed(() => {
    const n = this.note();
    return n.status === 'OPEN' && !!n.dueDate && n.dueDate < this.today() && !this.archived();
  });
  protected readonly day = computed(() => {
    const n = this.note();
    if (n.status !== 'DONE') return shortDay(n.dueDate, this.today());
    // Resolvida já tem o chip: o rodapé diz só quando ("Hoje, 14:40"), para caber ao lado do menu.
    const at = parseServerTime(n.resolvedAt ?? n.doneAt);
    const resolved = this.resolved();
    if (!at) return resolved ? '' : 'Feita';
    const [, m, d] = this.today().split('-');
    const today = formatDayMonth(at) === `${d}/${m}`;
    if (resolved) return today ? `Hoje, ${formatTime(at)}` : `Em ${formatDayMonth(at)}`;
    return today ? `Feita hoje, ${formatTime(at)}` : `Feita em ${formatDayMonth(at)}`;
  });
  /** No visual novo a resolvida diz também quem resolveu. */
  protected readonly footer = computed(() => {
    const who = this.next() && this.resolved() ? this.note().resolvedByName : null;
    return who ? [who, this.day().toLowerCase()].filter(Boolean).join(', ') : this.day();
  });
  /** Aberta: "Concluir". Feita: só o menu (Reabrir, Arquivar). Arquivada: o botão "Desarquivar" embaixo. */
  protected readonly roundAction = computed<{ action: NoteMenuAction; label: string; icon: string } | null>(() => {
    const t = this.note().title;
    if (!this.can.change() || this.archived() || this.done()) return null;
    return { action: 'resolve', label: `Concluir: ${t}`, icon: ACTION_ICON.check };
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
}
