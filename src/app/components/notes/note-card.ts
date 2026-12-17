import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { NoteLinksService } from '../../services/note-links.service';
import { NOTE_KIND_LABEL, NOTE_LINK_ROUTE, NoteDto, isCheckable } from '../../types/note.types';
import { authorLine } from '../../utils/note-view';
import { NoteCheck } from './note-check';
import { INK, NOTE_DOT, NOTE_PAINT } from './note-paint';

const SHORT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "17 dez" de um `yyyy-MM-dd`; "Sem dia" sem data. */
export function shortDay(iso: string | null): string {
  if (!iso) return 'Sem dia';
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${SHORT_MONTHS[m - 1]}`;
}

/**
 * Uma anotação como cartão pintado (o mural da página): tipo em cima, título em negrito, o
 * começo do texto, o vínculo como pílula e, embaixo, o dia e o círculo de concluir.
 *
 * O cartão inteiro abre o detalhe (o botão do título se estica por cima dele); o círculo e a
 * pílula do vínculo ficam por cima, com alvo próprio. Ao concluir, a tinta escorre para a
 * superfície neutra, o título ganha um risco que se desenha e o círculo enche de verde, como
 * nos Lembretes do iOS. Movimento reduzido: troca direta.
 */
@Component({
  selector: 'app-note-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NoteCheck, RouterLink],
  host: { class: 'block' },
  template: `
    <article
      class="card group relative isolate flex flex-col gap-2.5 rounded-[1.375rem] p-4 pb-3"
      [class]="surface()"
      [class.is-done]="done()"
      [attr.data-done]="done() ? '' : null"
      [attr.data-kind]="note().kind"
      data-note-card
    >
      <div class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em]" [class.opacity-70]="!done()">
        @if (done()) {
          <span class="size-2 rounded-full" [class]="dot()" aria-hidden="true"></span>
        }
        <span data-note-kind>{{ kindLabel() }}</span>
        @if (done()) {
          <span class="font-semibold normal-case tracking-normal text-emerald-600 dark:text-emerald-400">· feita</span>
        }
      </div>

      <button
        type="button"
        class="stretch text-left rounded-lg focus:outline-none"
        [attr.aria-label]="'Abrir ' + note().title"
        data-note-open
        (click)="opened.emit(note())"
      >
        <span class="block text-[1.1875rem] leading-[1.2] font-bold tracking-[-0.015em] [text-wrap:balance] break-words">
          <span class="strike">{{ note().title }}</span>
        </span>
      </button>

      @if (note().body) {
        <p class="text-sm leading-snug line-clamp-4 break-words [text-wrap:pretty]" [class.opacity-75]="!done()">{{ note().body }}</p>
      }

      @if (link(); as l) {
        <a
          class="press relative z-10 self-start inline-flex items-center gap-1.5 min-h-8 max-w-full px-2.5 rounded-full
                 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [class]="done() ? 'bg-surface-sunken dark:bg-surface-strong text-fg-soft' : 'bg-neutral-950/10 hover:bg-neutral-950/15'"
          [routerLink]="l.route"
          [attr.aria-label]="'Abrir ' + l.label"
          data-note-link
        >
          <svg viewBox="0 0 16 16" class="size-3 shrink-0" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1" />
          </svg>
          <span class="truncate">{{ l.label }}</span>
        </a>
      }

      <div class="mt-1 flex items-end justify-between gap-2">
        <div class="min-w-0 text-xs tabular-nums leading-tight" [class.opacity-70]="!done()">
          <p class="font-bold" data-note-day>{{ day() }}</p>
          @if (meta()) {
            <p class="truncate">{{ meta() }}</p>
          }
        </div>
        @if (checkable()) {
          <span class="relative z-10 mr-1 mb-1">
            <app-note-check [done]="done()" [busy]="busy()" [paint]="!done()" [label]="checkLabel()" (toggled)="toggled.emit(note())" />
          </span>
        } @else {
          <span class="size-8 shrink-0 rounded-full bg-neutral-950 text-white grid place-items-center
                       transition-transform duration-200 group-hover:-rotate-45 motion-reduce:transition-none" aria-hidden="true">
            <svg viewBox="0 0 16 16" class="size-3.5" fill="none" stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8h9M9 4.5L12.5 8 9 11.5" /></svg>
          </span>
        }
      </div>
    </article>
  `,
  styles: `
    .card {
      transition-property: background-color, color, box-shadow, transform;
      transition-duration: 450ms, 300ms, 200ms, 200ms;
      transition-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
    }
    .card:active:not(:has([data-note-check]:active, [data-note-link]:active)) { transform: scale(0.98); }
    @media (hover: hover) and (pointer: fine) {
      .card:hover { transform: translateY(-2px); box-shadow: 0 14px 30px -18px rgb(0 0 0 / 0.55); }
    }
    /* O botão do título cobre o cartão inteiro: um toque em qualquer lugar abre o detalhe. */
    .stretch::after { content: ''; position: absolute; inset: 0; border-radius: inherit; z-index: 0; }
    .stretch:focus-visible::after { box-shadow: 0 0 0 2px var(--color-primary-400); }
    /* Risco que se desenha da esquerda para a direita, linha a linha. */
    .strike {
      background-image: linear-gradient(currentColor, currentColor);
      background-repeat: no-repeat;
      background-position: 0 58%;
      background-size: 0% 2px;
      box-decoration-break: clone;
      -webkit-box-decoration-break: clone;
      transition: background-size 380ms 120ms cubic-bezier(0.65, 0, 0.35, 1);
    }
    .is-done .strike { background-size: 100% 2px; }
    @media (prefers-reduced-motion: reduce) {
      .card, .strike { transition: none; }
      .card:hover, .card:active { transform: none; }
    }
  `,
})
export class NoteCard {
  private readonly links = inject(NoteLinksService);

  readonly note = input.required<NoteDto>();
  /** `yyyy-MM-dd` de hoje (o autor mostra a hora quando a nota é de hoje). */
  readonly today = input.required<string>();
  readonly busy = input(false);

  readonly toggled = output<NoteDto>();
  readonly opened = output<NoteDto>();

  protected readonly checkable = computed(() => isCheckable(this.note().kind));
  protected readonly done = computed(() => this.note().status === 'DONE');
  protected readonly kindLabel = computed(() => NOTE_KIND_LABEL[this.note().kind]);
  protected readonly dot = computed(() => NOTE_DOT[this.note().kind]);
  /** Pintado enquanto aberto; feito, perde a tinta e recua para a superfície. */
  protected readonly surface = computed(() =>
    this.done()
      ? 'bg-surface text-fg-subtle shadow-sm dark:shadow-none'
      : `${NOTE_PAINT[this.note().kind]} ${INK} shadow-[0_1px_0_rgb(255_255_255/0.35)_inset]`,
  );
  protected readonly day = computed(() => shortDay(this.note().dueDate));
  protected readonly meta = computed(() => authorLine(this.note(), this.today()));
  protected readonly checkLabel = computed(() => `Concluir ${this.note().title}`);
  protected readonly link = computed(() => {
    const n = this.note();
    if (!n.linkType || !n.linkId) return null;
    return {
      label: n.linkLabel || this.links.labelOf()(n.linkType, n.linkId),
      route: [NOTE_LINK_ROUTE[n.linkType], n.linkId],
    };
  });
}
