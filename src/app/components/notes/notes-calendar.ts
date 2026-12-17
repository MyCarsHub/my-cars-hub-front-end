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
import { DONE_PAINT, INK, PENDING_PAINT } from './note-paint';

export interface NoteDayCell {
  /** `yyyy-MM-dd`; vazio nas casas de fora do mês. */
  readonly date: string;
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
  const byDate = new Map(days.map((d) => [d.date, d]));
  const pad: NoteDayCell = { date: '', day: 0, open: 0, done: 0, isToday: false, isPad: true };
  const cells: NoteDayCell[] = Array.from({ length: startPad }, () => pad);
  for (let d = 1; d <= length; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    const hit = byDate.get(date);
    cells.push({ date, day: d, open: hit?.open ?? 0, done: hit?.done ?? 0, isToday: date === today, isPad: false });
  }
  while (cells.length % 7 !== 0) cells.push(pad);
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

/** Tinta da casa: âmbar se há pendente, verde se tudo foi feito, sem tinta se o dia está livre. */
export function dayPaint(cell: Pick<NoteDayCell, 'open' | 'done'>): string {
  if (cell.open > 0) return `${PENDING_PAINT} ${INK} font-semibold`;
  if (cell.done > 0) return `${DONE_PAINT} ${INK} font-semibold`;
  return 'bg-surface-sunken';
}

/**
 * Mês das anotações no computador. A estrutura é a do Calendário financeiro do Dashboard
 * (`app-calendar-nav`, letras da semana, grade 7×, casas quadradas, hoje com contorno laranja,
 * escolhido com o anel laranja). O que muda: o dia com nota é pintado (âmbar = tem pendente,
 * verde = tudo feito) com o número de notas no canto. Nenhuma casa branca.
 *
 * Quem usa guarda o dia escolhido e o mês: `daySelect` e `monthChange` (`yyyy-MM`, também no início).
 */
@Component({
  selector: 'app-notes-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CalendarNav],
  host: { class: 'block min-w-0' },
  template: `
    <app-calendar-nav [label]="label()" (prev)="shift(-1)" (today)="goToday()" (next)="shift(1)" />

    <div class="mx-auto w-full max-w-[23rem]">
      <div class="grid grid-cols-7 gap-1 mb-1.5" aria-hidden="true">
        @for (w of weekdays; track $index) {
          <div class="text-xs lg:text-[11px] text-fg-subtle text-center">{{ w }}</div>
        }
      </div>
      <div class="grid grid-cols-7 gap-1 transition-opacity duration-200" [class.opacity-60]="loading()" data-notes-grid>
        @for (cell of cells(); track $index) {
          @if (cell.isPad) {
            <div class="min-w-0 aspect-square rounded-xl bg-surface-sunken/40"></div>
          } @else {
            <button
              type="button"
              class="cell relative min-w-0 aspect-square rounded-xl flex items-center justify-center
                     text-sm tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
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
                  class="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-neutral-950 text-white
                         text-[10px] font-bold leading-4 text-center tabular-nums"
                  aria-hidden="true"
                  data-count
                >{{ cell.open || cell.done }}</span>
              }
            </button>
          }
        }
      </div>
    </div>
  `,
  styles: `
    .cell {
      transition-property: background-color, color, box-shadow, transform;
      transition-duration: 160ms;
      transition-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
    }
    .cell:active { transform: scale(0.94); }
    @media (prefers-reduced-motion: reduce) { .cell { transition: none; } .cell:active { transform: none; } }
  `,
})
export class NotesCalendar implements OnInit {
  readonly days = input<readonly NoteCalendarDay[]>([]);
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

  /** Tinta + hoje (contorno laranja) + escolhido (anel laranja), como no Dashboard. */
  protected cellClass(cell: NoteDayCell): string {
    const painted = cell.open + cell.done > 0;
    const parts = [dayPaint(cell)];
    if (!painted) parts.push(cell.isToday ? 'text-primary-500' : 'text-fg-body');
    if (cell.isToday) parts.push('border-2 border-primary-500 font-semibold');
    if (cell.date === this.selectedDate()) parts.push('ring-2 ring-primary-500');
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
    const parts = [`Dia ${cell.day}`];
    if (cell.open) parts.push(cell.open === 1 ? '1 pendente' : `${cell.open} pendentes`);
    if (cell.done) parts.push(cell.done === 1 ? '1 feita' : `${cell.done} feitas`);
    return parts.join(', ');
  }
}
