import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { addDays } from '../calendar-field/calendar-math';
import { DayKinds, DaySquare, daySquares } from './note-month';
import { MONTHS } from './notes-calendar';

const LETTER = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** Cor de cada quadradinho (classes por extenso para o Tailwind). */
const SQUARE: Record<DaySquare, string> = {
  TASK: 'bg-note-task',
  NOTE: 'bg-note-note',
  COMPLAINT: 'bg-note-complaint',
  DONE: 'bg-fg-faint',
};

export interface WeekDay {
  readonly date: string;
  readonly day: number;
  /** "S", ou "Hoje" no dia de hoje. */
  readonly caption: string;
  readonly isToday: boolean;
  readonly squares: readonly string[];
  readonly label: string;
}

/** Domingo a sábado da semana de `day` (`yyyy-MM-dd`), com os quadradinhos de cada dia. */
export function weekOf(day: string, kinds: ReadonlyMap<string, DayKinds>, today: string): WeekDay[] {
  const [y, m, d] = day.split('-').map(Number);
  const sunday = addDays(day, -new Date(Date.UTC(y, m - 1, d)).getUTCDay());
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(sunday, i);
    const k = kinds.get(date);
    const isToday = date === today;
    const n = Number(date.slice(8));
    const open = k ? k.open.TASK + k.open.NOTE + k.open.COMPLAINT : 0;
    const parts = [`${isToday ? 'Hoje, ' : ''}${LONG[i]}, dia ${n}`];
    if (open) parts.push(open === 1 ? '1 pendente' : `${open} pendentes`);
    if (k?.done) parts.push(k.done === 1 ? '1 feita' : `${k.done} feitas`);
    if (!open && !k?.done) parts.push('nada');
    return {
      date,
      day: n,
      caption: isToday ? 'Hoje' : LETTER[i],
      isToday,
      squares: daySquares(k).map((s) => SQUARE[s]),
      label: parts.join(', '),
    };
  });
}

/**
 * Faixa da semana do celular (canvas AnotCel): um cartão com o mês, "Ver o mês" e os sete dias.
 * O dia escolhido é a pílula laranja, que desliza até o dia tocado; hoje se chama "Hoje". Cada
 * dia mostra um quadradinho por nota, na cor do tipo (cinza = feita).
 */
@Component({
  selector: 'app-notes-week-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-1.5 rounded-[1.125rem] bg-surface px-2 pt-3 pb-2' },
  template: `
    <div class="flex items-center justify-between px-2">
      <h2 class="font-display text-sm font-semibold text-fg" data-calendar-month>{{ month() }}</h2>
      <button
        type="button"
        class="press inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-[13px] font-medium text-fg-soft hover:text-fg
               focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
        [attr.aria-expanded]="monthOpen()"
        aria-controls="notes-month-calendar"
        data-month-toggle
        (click)="monthToggle.emit()"
      >
        {{ monthOpen() ? 'Ver a semana' : 'Ver o mês' }}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
             class="transition-transform duration-200 motion-reduce:transition-none" [class.rotate-90]="monthOpen()">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
    </div>
    <div class="relative grid grid-cols-7 gap-1" role="group" aria-label="Dias da semana" data-week-strip>
      <span class="pill pointer-events-none absolute inset-y-0 left-0 rounded-full bg-primary-500" [style.--i]="index()" aria-hidden="true"></span>
      @for (d of week(); track d.date) {
        <button
          type="button"
          class="press relative min-w-0 min-h-[4.75rem] rounded-full pt-2 pb-2.5 flex flex-col items-center gap-1
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 [--press-scale:0.94]"
          [class]="d.date === selectedDate() ? 'text-white' : 'text-fg'"
          [attr.aria-label]="d.label"
          [attr.aria-pressed]="d.date === selectedDate()"
          [attr.aria-current]="d.isToday ? 'date' : null"
          [attr.data-date]="d.date"
          (click)="daySelect.emit(d.date)"
        >
          <small class="text-[11px] leading-none" [class]="d.date === selectedDate() ? 'font-semibold text-white' : 'font-medium text-fg-subtle'">{{ d.caption }}</small>
          <b class="font-display text-[17px] font-semibold leading-6 tabular-nums">{{ d.day }}</b>
          <span class="flex min-h-1.5 gap-[3px]" aria-hidden="true">
            @for (s of d.squares; track $index) {
              <i class="block size-1.5 rounded-[2px]" [class]="s" [class.ring-1]="d.date === selectedDate()" [class.ring-black/25]="d.date === selectedDate()" data-square></i>
            }
          </span>
        </button>
      }
    </div>
  `,
  styles: `
    .pill {
      width: calc((100% - 1.5rem) / 7);
      transform: translateX(calc(var(--i) * (100% + 0.25rem)));
      transition: transform 320ms cubic-bezier(0.32, 0.72, 0, 1);
    }
    @media (prefers-reduced-motion: reduce) { .pill { transition: none; } }
  `,
})
export class NotesWeekStrip {
  readonly kinds = input<ReadonlyMap<string, DayKinds>>(new Map());
  readonly today = input.required<string>();
  readonly selectedDate = input.required<string>();
  readonly monthOpen = input(false);

  readonly daySelect = output<string>();
  readonly monthToggle = output<void>();

  protected readonly week = computed(() => weekOf(this.selectedDate(), this.kinds(), this.today()));
  protected readonly index = computed(() => this.week().findIndex((d) => d.date === this.selectedDate()));
  protected readonly month = computed(() => MONTHS[Number(this.selectedDate().slice(5, 7)) - 1]);
}
