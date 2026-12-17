import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  input,
  output,
  signal,
} from '@angular/core';

import { NoteCalendarDay } from '../../types/note.types';
import { CalendarNav } from '../calendar-nav/calendar-nav';
import { shiftMonth } from '../calendar-field/calendar-math';
import { DayKinds, dominantKind } from './note-month';
import { INK, NOTE_PAINT } from './note-paint';

export interface NoteDayCell {
  /** `yyyy-MM-dd`; vazio nas casas de fora do mês. */
  readonly date: string;
  /** Dia do mês; nas casas de fora, o número do mês vizinho (só para ver, não toca). */
  readonly day: number;
  readonly open: number;
  readonly done: number;
  readonly isToday: boolean;
  readonly isPad: boolean;
}

export const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

/** "Dezembro de 2026" de um `yyyy-MM`. */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m ? `${MONTHS[m - 1]} de ${y}` : '';
}

/** Casas do mês (`yyyy-MM`), domingo primeiro, completadas até múltiplo de 7. */
export function buildNoteMonth(month: string, days: readonly NoteCalendarDay[], today: string): NoteDayCell[] {
  const [y, m] = month.split('-').map(Number);
  const startPad = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const prevLength = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const pad = (day: number): NoteDayCell => ({ date: '', day, open: 0, done: 0, isToday: false, isPad: true });
  const cells: NoteDayCell[] = Array.from({ length: startPad }, (_, i) => pad(prevLength - startPad + 1 + i));
  for (let d = 1; d <= length; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    const hit = byDate.get(date);
    cells.push({ date, day: d, open: hit?.open ?? 0, done: hit?.done ?? 0, isToday: date === today, isPad: false });
  }
  for (let next = 1; cells.length % 7 !== 0; next++) cells.push(pad(next));
  return cells;
}

/** Pendentes e feitas do mês (`yyyy-MM`) somadas dos dias. */
export function monthTotals(days: readonly NoteCalendarDay[], month: string): { open: number; done: number } {
  let open = 0;
  let done = 0;
  for (const d of days) {
    if (!d.date.startsWith(month)) continue;
    open += d.open;
    done += d.done;
  }
  return { open, done };
}

/**
 * Tinta da casa. Com pendente: a cor do tipo que domina o dia (a amostra do mês diz o tipo; sem
 * ela, Tarefa). Só feitas: sem tinta, número apagado. Dia livre: a superfície do cartão. Nunca branco.
 */
export function dayPaint(cell: Pick<NoteDayCell, 'open' | 'done'>, kinds?: DayKinds): string {
  if (cell.open > 0) return `${NOTE_PAINT[dominantKind(kinds) ?? 'TASK']} ${INK}`;
  if (cell.done > 0) return 'bg-surface-sunken text-fg-subtle';
  return 'bg-surface-sunken text-fg-body';
}

/**
 * Mês das anotações no computador (canvas AnotDesk). Cabeçalho "Calendário" com o mês e
 * "‹ Hoje ›" (o `app-calendar-nav` do Dashboard), casas quadradas com o número no canto, o dia
 * com nota pintado na cor do tipo e a contagem num selo dentro da casa; o dia escolhido ganha o
 * anel laranja. Legenda embaixo. Nenhuma casa branca.
 *
 * Quem usa guarda o dia escolhido e o mês: `daySelect` e `monthChange` (`yyyy-MM`, também no início).
 */
@Component({
  selector: 'app-notes-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CalendarNav],
  host: { class: 'flex min-w-0 flex-col gap-3.5' },
  template: `
    <app-calendar-nav heading="Calendário" [label]="label()" (prev)="shift(-1)" (today)="goToday()" (next)="shift(1)" />

    <div class="grid grid-cols-7 gap-1.5 transition-opacity duration-200" [class.opacity-60]="loading()" data-notes-grid>
      @for (w of weekdays; track $index) {
        <span class="pb-0.5 text-center text-[11px] text-fg-subtle" aria-hidden="true">{{ w }}</span>
      }
      @for (cell of cells(); track $index) {
        @if (cell.isPad) {
          <span class="min-w-0 aspect-square rounded-xl p-[7px] font-display text-[13px] font-semibold tabular-nums text-fg-faint/50" aria-hidden="true">{{ cell.day }}</span>
        } @else {
          <button
            type="button"
            class="cell relative min-w-0 aspect-square rounded-xl p-[7px] flex items-start justify-start text-left
                   font-display text-[13px] font-semibold tabular-nums
                   focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
            [class]="cellClass(cell)"
            [attr.aria-label]="cellLabel(cell)"
            [attr.aria-pressed]="cell.date === selectedDate()"
            [attr.aria-current]="cell.isToday ? 'date' : null"
            [attr.data-date]="cell.date"
            [attr.data-today]="cell.isToday ? '' : null"
            (click)="daySelect.emit(cell.date)"
          >
            {{ cell.day }}
            @if (cell.open + cell.done > 0) {
              <span
                class="absolute top-1 right-1 min-w-[1.125rem] h-[1.125rem] px-1 rounded-full grid place-items-center
                       font-body text-[10px] font-bold leading-none tabular-nums"
                [class]="cell.open ? 'bg-note-ink text-white' : 'ring-1 ring-inset ring-fg-faint text-fg-subtle'"
                aria-hidden="true"
                data-count
              >{{ cell.open + cell.done }}</span>
            }
          </button>
        }
      }
    </div>

    <div class="flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs text-fg-muted" aria-hidden="true" data-legend>
      <span class="inline-flex items-center gap-1.5"><i class="size-2.5 rounded-[3px] bg-note-task"></i>Tarefa</span>
      <span class="inline-flex items-center gap-1.5"><i class="size-2.5 rounded-[3px] bg-note-note"></i>Anotação</span>
      <span class="inline-flex items-center gap-1.5"><i class="size-2.5 rounded-[3px] bg-note-complaint"></i>Reclamação</span>
      <span class="inline-flex items-center gap-1.5"><i class="size-2.5 rounded-[3px] ring-1 ring-inset ring-fg-faint"></i>Tudo feito</span>
    </div>
  `,
  styles: `
    .cell {
      transition-property: background-color, color, box-shadow, transform;
      transition-duration: 160ms;
      transition-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
    }
    .cell:active { transform: scale(0.95); }
    @media (prefers-reduced-motion: reduce) { .cell { transition: none; } .cell:active { transform: none; } }
  `,
})
export class NotesCalendar implements OnInit {
  readonly days = input<readonly NoteCalendarDay[]>([]);
  /** Tipos por dia, da amostra do mês; dia ausente pinta como Tarefa. */
  readonly kinds = input<ReadonlyMap<string, DayKinds>>(new Map());
  /** `yyyy-MM-dd` de hoje no fuso do negócio. */
  readonly today = input.required<string>();
  readonly selectedDate = input<string | null>(null);
  readonly loading = input(false);

  readonly daySelect = output<string>();
  readonly monthChange = output<string>();

  protected readonly weekdays = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  protected readonly month = signal('');

  ngOnInit(): void {
    this.month.set((this.selectedDate() ?? this.today()).slice(0, 7));
    this.monthChange.emit(this.month());
  }

  protected readonly label = computed(() => monthLabel(this.month()));

  protected readonly cells = computed(() =>
    this.month() ? buildNoteMonth(this.month(), this.days(), this.today()) : [],
  );

  /** Tinta + hoje (número laranja, se a casa não for pintada) + escolhido (anel laranja). */
  protected cellClass(cell: NoteDayCell): string {
    let paint = dayPaint(cell, this.kinds().get(cell.date));
    if (cell.isToday && cell.open === 0) paint = paint.replace(/text-fg-\w+/, 'text-primary-500');
    const parts = [paint];
    if (cell.date === this.selectedDate()) parts.push('ring-2 ring-primary-500 ring-offset-2 ring-offset-surface');
    return parts.join(' ');
  }

  protected shift(n: number): void {
    this.setMonth(shiftMonth(this.month(), n));
  }

  protected goToday(): void {
    this.setMonth(this.today().slice(0, 7));
    this.daySelect.emit(this.today());
  }

  private setMonth(month: string): void {
    if (month === this.month()) return;
    this.month.set(month);
    this.monthChange.emit(month);
  }

  protected cellLabel(cell: NoteDayCell): string {
    const parts = [cell.isToday ? `Hoje, dia ${cell.day}` : `Dia ${cell.day}`];
    if (cell.open) parts.push(cell.open === 1 ? '1 pendente' : `${cell.open} pendentes`);
    if (cell.done) parts.push(cell.done === 1 ? '1 feita' : `${cell.done} feitas`);
    return parts.join(', ');
  }
}
