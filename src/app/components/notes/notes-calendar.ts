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
import { shiftMonth } from '../calendar-field/calendar-math';

export interface NoteDayCell {
  /** `yyyy-MM-dd`; vazio nas casas de fora do mês. */
  readonly date: string;
  readonly day: number;
  readonly open: number;
  readonly done: number;
  readonly isToday: boolean;
  readonly isPad: boolean;
}

const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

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

/**
 * Mês das anotações. Mesma grade, cabeçalho e botões do Calendário financeiro do Dashboard
 * (`app-financial-calendar`), com o que muda para notas: um ponto laranja onde há pendente e
 * um verde onde há feita, e os totais do mês embaixo em contagem (não em reais).
 *
 * Quem usa guarda o dia escolhido e o mês: `daySelect` e `monthChange` (`yyyy-MM`, também no início).
 */
@Component({
  selector: 'app-notes-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <div class="flex items-center justify-between gap-2 mb-4">
      <p class="text-[17px] font-semibold text-fg min-w-0 truncate" aria-live="polite" data-notes-month>{{ monthLabel() }}</p>
      <div class="flex items-center gap-1.5 shrink-0">
        <button type="button" class="press size-11 rounded-xl bg-surface-sunken text-fg-soft hover:text-fg flex items-center justify-center
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                aria-label="Mês anterior" (click)="shift(-1)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <button type="button" class="press min-h-11 px-3.5 rounded-xl bg-surface-sunken text-fg-soft text-sm font-medium hover:text-fg
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                data-notes-today (click)="goToday()">Hoje</button>
        <button type="button" class="press size-11 rounded-xl bg-surface-sunken text-fg-soft hover:text-fg flex items-center justify-center
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                aria-label="Próximo mês" (click)="shift(1)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
    </div>

    <div class="mx-auto w-full max-w-[23rem] lg:max-w-none">
      <div class="grid grid-cols-7 gap-1 mb-1.5" aria-hidden="true">
        @for (w of weekdays; track $index) {
          <div class="text-xs text-fg-subtle text-center">{{ w }}</div>
        }
      </div>
      <div class="grid grid-cols-7 gap-1" [class.opacity-60]="loading()" data-notes-grid>
        @for (cell of cells(); track $index) {
          @if (cell.isPad) {
            <div class="aspect-square rounded-xl bg-surface-sunken/40"></div>
          } @else {
            <button
              type="button"
              class="cell aspect-square min-w-0 rounded-xl bg-surface-sunken flex flex-col items-center justify-center gap-1
                     text-sm tabular-nums text-fg-body focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              [class.is-today]="cell.isToday"
              [class.is-selected]="cell.date === selectedDate()"
              [attr.aria-label]="cellLabel(cell)"
              [attr.aria-pressed]="cell.date === selectedDate()"
              [attr.aria-current]="cell.isToday ? 'date' : null"
              [attr.data-date]="cell.date"
              (click)="daySelect.emit(cell.date)"
            >
              <span>{{ cell.day }}</span>
              <span class="flex h-1.5 gap-[3px]">
                @if (cell.open > 0) {
                  <span class="size-1.5 rounded-full bg-primary-500" data-dot="open"></span>
                }
                @if (cell.done > 0) {
                  <span class="size-1.5 rounded-full bg-emerald-500" data-dot="done"></span>
                }
              </span>
            </button>
          }
        }
      </div>
    </div>

    <div class="grid grid-cols-2 gap-2 mt-4">
      <div class="rounded-xl bg-surface-sunken px-3 py-2.5" data-tile="open">
        <p class="text-xs text-fg-muted">Pendentes no mês</p>
        <p class="text-base font-semibold text-fg tabular-nums">{{ totals().open }}</p>
      </div>
      <div class="rounded-xl bg-surface-sunken px-3 py-2.5" data-tile="done">
        <p class="text-xs text-fg-muted">Feitas no mês</p>
        <p class="text-base font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">{{ totals().done }}</p>
      </div>
    </div>
  `,
  styles: `
    .cell { transition: background-color 160ms ease, color 160ms ease, transform 160ms cubic-bezier(0.32, 0.72, 0, 1); }
    .cell:active { transform: scale(0.94); }
    .cell.is-today { color: var(--color-primary-500); font-weight: 600; box-shadow: inset 0 0 0 2px var(--color-primary-500); }
    /* Escolhido: o preenchido do Calendário do iOS, em fg sobre canvas (contraste máximo nos dois temas). */
    .cell.is-selected { background: var(--color-fg); color: var(--color-canvas); font-weight: 600; }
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

  protected readonly monthLabel = computed(() => {
    const [y, m] = this.month().split('-').map(Number);
    return m ? `${MONTHS[m - 1]} de ${y}` : '';
  });

  protected readonly cells = computed(() =>
    this.month() ? buildNoteMonth(this.month(), this.days(), this.today()) : [],
  );

  protected readonly totals = computed(() => {
    const prefix = this.month();
    let open = 0;
    let done = 0;
    for (const d of this.days()) {
      if (!d.date.startsWith(prefix)) continue;
      open += d.open;
      done += d.done;
    }
    return { open, done };
  });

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
