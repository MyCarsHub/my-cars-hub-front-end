import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { NoteCalendarDay } from '../../types/note.types';
import { CalendarNav } from '../calendar-nav/calendar-nav';
import { shiftMonth } from '../calendar-field/calendar-math';
import { DOT_CLASS, DayKinds, dayDots } from './note-month';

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
 * Mês das anotações, no padrão do Calendário do Dashboard (`app-financial-calendar`): cabeçalho
 * "‹ Hoje ›" do `app-calendar-nav`, casas quadradas `bg-surface-sunken` com o número e uma
 * bolinha por tipo presente no dia; hoje com contorno laranja, o dia escolhido com o anel. Nada
 * de casa pintada nem selo de contagem: a contagem vai no rótulo da casa e na lista do dia.
 *
 * Quem usa guarda o dia escolhido e o mês: `daySelect` e `monthChange` (`yyyy-MM`, também no início).
 */
@Component({
  selector: 'app-notes-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CalendarNav],
  host: { class: 'flex min-w-0 flex-col' },
  template: `
    <!-- Dentro do \`app-page-card\` "Calendário": a partir de sm o "‹ Hoje ›" sobe para o lado do título, como no Dashboard. -->
    <app-calendar-nav [label]="label()" (prev)="shift(-1)" (today)="goToday()" (next)="shift(1)" />

    <div class="mx-auto w-full max-w-[23rem] xl:max-w-none transition-opacity duration-200" [class.opacity-60]="loading()" data-notes-grid>
      <div class="grid grid-cols-7 gap-1 mb-1.5">
        @for (w of weekdays; track $index) {
          <div class="min-w-0 text-xs xl:text-[11px] xl:py-0.5 text-fg-subtle text-center" aria-hidden="true">{{ w }}</div>
        }
      </div>
      <div class="grid grid-cols-7 gap-1">
        @for (cell of cells(); track $index) {
          @if (cell.isPad) {
            <div class="min-w-0 aspect-square rounded-xl bg-surface-sunken/40 xl:rounded-[10px] xl:border xl:border-edge"></div>
          } @else {
            <button
              type="button"
              class="min-w-0 aspect-square rounded-xl bg-surface-sunken flex flex-col items-center justify-center gap-1
                     text-sm tabular-nums transition-colors
                     xl:rounded-[10px] xl:border xl:flex-row xl:items-start xl:justify-start
                     xl:px-[7px] xl:py-1.5 xl:text-xs xl:font-semibold xl:text-left
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              [class.border-2]="cell.isToday"
              [class.border-primary-500]="cell.isToday"
              [class.xl:border-primary-500]="cell.isToday"
              [class.xl:border-edge]="!cell.isToday"
              [class.xl:bg-primary-500/12]="cell.isToday"
              [class.font-semibold]="cell.isToday"
              [class.text-primary-500]="cell.isToday"
              [class.text-fg-body]="!cell.isToday"
              [class.ring-2]="selectedDate() === cell.date"
              [class.ring-primary-500]="selectedDate() === cell.date"
              [attr.aria-label]="cellLabel(cell)"
              [attr.aria-pressed]="cell.date === selectedDate()"
              [attr.aria-current]="cell.isToday ? 'date' : null"
              [attr.data-date]="cell.date"
              [attr.data-today]="cell.isToday ? '' : null"
              (click)="daySelect.emit(cell.date)"
            >
              <span class="contents xl:flex xl:w-full xl:flex-col xl:items-start xl:gap-1">
                <span>{{ cell.day }}</span>
                <!-- Pontos numa linha própria, embaixo do número, em toda largura: três tipos não cabem ao lado numa casa de 40px. -->
                <span class="flex min-h-1.5 gap-0.5 xl:gap-[3px]">
                  @for (dot of dots(cell); track $index) {
                    <span class="shrink-0 size-1.5 rounded-full" [class]="dot" aria-hidden="true" data-dot></span>
                  }
                </span>
              </span>
            </button>
          }
        }
      </div>
    </div>

    <div class="mt-4 flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs text-fg-muted" aria-hidden="true" data-legend>
      <span class="inline-flex items-center gap-1.5"><i class="size-1.5 rounded-full bg-rental-action-500"></i>Tarefa</span>
      <span class="inline-flex items-center gap-1.5"><i class="size-1.5 rounded-full bg-success-500"></i>Anotação</span>
      <span class="inline-flex items-center gap-1.5"><i class="size-1.5 rounded-full bg-brand-strong"></i>Reclamação</span>
    </div>
  `,
})
export class NotesCalendar implements OnInit {
  readonly days = input<readonly NoteCalendarDay[]>([]);
  /** Tipos por dia, da amostra do mês; dia contado e fora da amostra ganha um ponto neutro. */
  readonly kinds = input<ReadonlyMap<string, DayKinds>>(new Map());
  /** `yyyy-MM-dd` de hoje no fuso do negócio. */
  readonly today = input.required<string>();
  readonly selectedDate = input<string | null>(null);
  readonly loading = input(false);

  readonly daySelect = output<string>();
  readonly monthChange = output<string>();

  protected readonly weekdays = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
  protected readonly month = signal('');

  constructor() {
    // Dia escolhido fora daqui (faixa da semana, link `?dia=`): o mês acompanha, para a grade e os
    // pontos nunca ficarem em meses diferentes.
    effect(() => {
      const day = this.selectedDate();
      if (day && untracked(this.month) && day.slice(0, 7) !== untracked(this.month)) {
        untracked(() => this.setMonth(day.slice(0, 7)));
      }
    });
  }

  ngOnInit(): void {
    this.month.set((this.selectedDate() ?? this.today()).slice(0, 7));
    this.monthChange.emit(this.month());
  }

  protected readonly label = computed(() => monthLabel(this.month()));

  protected readonly cells = computed(() =>
    this.month() ? buildNoteMonth(this.month(), this.days(), this.today()) : [],
  );

  /** Uma bolinha por tipo presente no dia (classes de cor). */
  protected dots(cell: NoteDayCell): string[] {
    return dayDots(this.kinds().get(cell.date), cell.open + cell.done > 0).map((d) => DOT_CLASS[d]);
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
