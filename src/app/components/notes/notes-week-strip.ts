import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { NoteCalendarDay } from '../../types/note.types';
import { CalendarNav } from '../calendar-nav/calendar-nav';
import { addDays } from '../calendar-field/calendar-math';
import { monthLabel } from './notes-calendar';

const SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export interface WeekDay {
  readonly date: string;
  readonly day: number;
  /** "Seg", ou "Hoje" no dia de hoje. */
  readonly caption: string;
  readonly isToday: boolean;
  readonly open: number;
  readonly done: number;
  readonly label: string;
}

/** Domingo a sábado da semana de `day` (`yyyy-MM-dd`). */
export function weekOf(day: string, days: readonly NoteCalendarDay[], today: string): WeekDay[] {
  const [y, m, d] = day.split('-').map(Number);
  const sunday = addDays(day, -new Date(Date.UTC(y, m - 1, d)).getUTCDay());
  const byDate = new Map(days.map((x) => [x.date, x]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(sunday, i);
    const hit = byDate.get(date);
    const open = hit?.open ?? 0;
    const done = hit?.done ?? 0;
    const isToday = date === today;
    const n = Number(date.slice(8));
    const parts = [`${isToday ? 'Hoje, ' : ''}${LONG[i]}, dia ${n}`];
    if (open) parts.push(open === 1 ? '1 pendente' : `${open} pendentes`);
    if (done) parts.push(done === 1 ? '1 feita' : `${done} feitas`);
    return { date, day: n, caption: isToday ? 'Hoje' : SHORT[i], isToday, open, done, label: parts.join(', ') };
  });
}

/**
 * Faixa da semana do celular (no lugar do mês): o dia escolhido vira a pílula laranja, que
 * desliza até o dia tocado; hoje se chama "Hoje". As setas andam uma semana (no mesmo dia da
 * semana) e "Hoje" volta. Ponto âmbar = tem pendente, verde = tudo feito.
 */
@Component({
  selector: 'app-notes-week-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CalendarNav],
  host: { class: 'block min-w-0' },
  template: `
    <app-calendar-nav
      [inCard]="false"
      [label]="label()"
      prevLabel="Semana anterior"
      nextLabel="Próxima semana"
      (prev)="daySelect.emit(shift(-7))"
      (today)="daySelect.emit(today())"
      (next)="daySelect.emit(shift(7))"
    />
    <div class="relative grid grid-cols-7" role="group" aria-label="Dias da semana" data-week-strip>
      <span class="pill pointer-events-none absolute inset-y-0 left-0 w-[calc(100%/7)] p-0.5" [style.--i]="index()" aria-hidden="true">
        <span class="block size-full rounded-2xl bg-primary-500 shadow-[0_8px_24px_-8px_var(--color-primary-500)]"></span>
      </span>
      @for (d of week(); track d.date) {
        <button
          type="button"
          class="press relative min-w-0 h-[4.25rem] rounded-2xl flex flex-col items-center justify-center gap-0.5
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 [--press-scale:0.94]"
          [class]="d.date === selectedDate() ? 'text-white' : d.isToday ? 'text-primary-500' : 'text-fg-body'"
          [attr.aria-label]="d.label"
          [attr.aria-pressed]="d.date === selectedDate()"
          [attr.aria-current]="d.isToday ? 'date' : null"
          [attr.data-date]="d.date"
          (click)="daySelect.emit(d.date)"
        >
          <span class="text-[11px] font-medium leading-none" [class.opacity-70]="d.date !== selectedDate() && !d.isToday">{{ d.caption }}</span>
          <span class="text-[19px] font-semibold leading-6 tabular-nums">{{ d.day }}</span>
          <span class="h-1.5 flex items-center" aria-hidden="true">
            @if (d.open) {
              <span class="size-1.5 rounded-full" [class]="d.date === selectedDate() ? 'bg-white' : 'bg-amber-300'" data-dot="open"></span>
            } @else if (d.done) {
              <span class="size-1.5 rounded-full" [class]="d.date === selectedDate() ? 'bg-white/70' : 'bg-emerald-400'" data-dot="done"></span>
            }
          </span>
        </button>
      }
    </div>
  `,
  styles: `
    .pill {
      transform: translateX(calc(var(--i) * 100%));
      transition: transform 320ms cubic-bezier(0.32, 0.72, 0, 1);
    }
    @media (prefers-reduced-motion: reduce) { .pill { transition: none; } }
  `,
})
export class NotesWeekStrip {
  readonly days = input<readonly NoteCalendarDay[]>([]);
  readonly today = input.required<string>();
  readonly selectedDate = input.required<string>();

  readonly daySelect = output<string>();

  protected readonly week = computed(() => weekOf(this.selectedDate(), this.days(), this.today()));
  protected readonly index = computed(() => this.week().findIndex((d) => d.date === this.selectedDate()));
  protected readonly label = computed(() => monthLabel(this.selectedDate().slice(0, 7)));

  protected shift(n: number): string {
    return addDays(this.selectedDate(), n);
  }
}
