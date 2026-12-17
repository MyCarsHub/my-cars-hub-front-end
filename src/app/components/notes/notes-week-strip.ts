import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { addDays } from '../calendar-field/calendar-math';
import { DOT_CLASS, DayKinds, dayDots } from './note-month';
import { MONTHS } from './notes-calendar';

const LETTER = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export interface WeekDay {
  readonly date: string;
  readonly day: number;
  /** Letra do dia da semana. */
  readonly caption: string;
  readonly isToday: boolean;
  /** Uma bolinha por tipo presente (classes de cor). */
  readonly dots: readonly string[];
  readonly label: string;
}

/** Domingo da semana de `day` (`yyyy-MM-dd`). */
function sundayOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return addDays(day, -new Date(Date.UTC(y, m - 1, d)).getUTCDay());
}

/** Os meses (`yyyy-MM`) que a semana de `day` toca: um, ou dois quando ela vira o mês. */
export function weekMonths(day: string): string[] {
  const sunday = sundayOf(day);
  return [...new Set([sunday.slice(0, 7), addDays(sunday, 6).slice(0, 7)])];
}

/** Domingo a sábado da semana de `day` (`yyyy-MM-dd`), com os quadradinhos de cada dia. */
export function weekOf(day: string, kinds: ReadonlyMap<string, DayKinds>, today: string): WeekDay[] {
  const sunday = sundayOf(day);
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
      caption: LETTER[i],
      isToday,
      dots: dayDots(k, false).map((d) => DOT_CLASS[d]),
      label: parts.join(', '),
    };
  });
}

/**
 * Faixa da semana do celular, dentro do cartão "Calendário" da página: o mês em pequeno (como o
 * `app-calendar-nav` do mês) e os sete dias com a MESMA casa do Calendário do Dashboard
 * (quadrada, `bg-surface-sunken`, contorno laranja em hoje, anel no dia escolhido, uma bolinha
 * por tipo presente). Quem abre o mês é a página; com o mês aberto a faixa sai.
 */
@Component({
  selector: 'app-notes-week-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-2' },
  template: `
    <p class="text-xs text-fg-muted" data-calendar-month>{{ month() }}</p>
    <div class="grid grid-cols-7 gap-1" aria-hidden="true">
      @for (d of week(); track d.date) {
        <span class="text-center text-xs text-fg-subtle">{{ d.caption }}</span>
      }
    </div>
    <div class="grid grid-cols-7 gap-1" role="group" aria-label="Dias da semana" data-week-strip>
      @for (d of week(); track d.date) {
        <button
          type="button"
          class="min-w-0 aspect-square rounded-xl bg-surface-sunken flex flex-col items-center justify-center gap-1
                 text-sm tabular-nums transition-colors
                 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          [class.border-2]="d.isToday"
          [class.border-primary-500]="d.isToday"
          [class.font-semibold]="d.isToday"
          [class.text-primary-500]="d.isToday"
          [class.text-fg-body]="!d.isToday"
          [class.ring-2]="d.date === selectedDate()"
          [class.ring-primary-500]="d.date === selectedDate()"
          [attr.aria-label]="d.label"
          [attr.aria-pressed]="d.date === selectedDate()"
          [attr.aria-current]="d.isToday ? 'date' : null"
          [attr.data-date]="d.date"
          (click)="daySelect.emit(d.date)"
        >
          <span>{{ d.day }}</span>
          <span class="flex min-h-1.5 gap-0.5">
            @for (dot of d.dots; track $index) {
              <span class="shrink-0 size-1.5 rounded-full" [class]="dot" aria-hidden="true" data-dot></span>
            }
          </span>
        </button>
      }
    </div>
  `,
})
export class NotesWeekStrip {
  readonly kinds = input<ReadonlyMap<string, DayKinds>>(new Map());
  readonly today = input.required<string>();
  readonly selectedDate = input.required<string>();

  readonly daySelect = output<string>();

  protected readonly week = computed(() => weekOf(this.selectedDate(), this.kinds(), this.today()));
  protected readonly month = computed(() => MONTHS[Number(this.selectedDate().slice(5, 7)) - 1]);
}
