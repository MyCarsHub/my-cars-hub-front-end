import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';

import { todayInBusinessTz } from '../../utils/business-clock';
import {
  CALENDAR_WEEKDAYS,
  brDay,
  dayForKey,
  dayLabel,
  isDay,
  monthOf,
  monthTitle,
  monthWeeks,
  outOfBounds,
  shiftMonth,
} from './calendar-math';

let nextId = 0;

export interface CalendarSpan {
  start: string;
  end: string;
}
type RangeEnd = 'start' | 'end';

interface DayCell {
  iso: string;
  day: number;
  label: string;
  cls: string;
  sel: boolean;
  off: boolean;
  tab: boolean;
  today: boolean;
}

/**
 * O calendário do app sempre aberto, para dentro de uma folha (irmão do `app-calendar-field`,
 * com a mesma grade, o mesmo teclado e o mesmo estilo).
 *
 * - `mode="range"`: os campos "De" e "Até" dizem qual ponta o próximo toque muda; escolhido o
 *   início, a vez passa para o fim. Um fim antes do início recomeça a escolha.
 * - `mode="day"`: um dia só, em `start`.
 * - `blocked`: dias que não se escolhem (já repassados), riscados. `marked`: um ponto verde.
 */
@Component({
  selector: 'app-calendar-inline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './calendar-inline.html',
  styleUrls: ['./calendar-field.css', './calendar-inline.css'],
})
export class CalendarInline implements OnInit {
  readonly mode = input<'range' | 'day'>('range');
  readonly ariaLabel = input('Período');
  /** yyyy-MM-dd */
  readonly start = model('');
  readonly end = model('');
  readonly min = input<string | null>(null);
  readonly max = input<string | null>(null);
  readonly blocked = input<readonly CalendarSpan[]>([]);
  readonly blockedLabel = input('Bloqueado');
  readonly marked = input<readonly string[]>([]);
  readonly markedLabel = input('Marcado');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly id = `ci-${++nextId}`;
  protected readonly weekdays = CALENDAR_WEEKDAYS;
  protected readonly today = todayInBusinessTz();
  protected readonly view = signal(monthOf(this.today));
  protected readonly active = signal<RangeEnd>('start');
  private readonly focusDay = signal('');
  private readonly marks = computed(() => new Set(this.marked()));

  protected readonly title = computed(() => monthTitle(this.view()));
  protected readonly canNext = computed(() => {
    const max = this.max();
    return !max || this.view() < monthOf(max);
  });
  protected readonly ends = computed(() => [
    { end: 'start' as const, label: 'De', text: brDay(this.start()) || 'dd/mm/aaaa' },
    { end: 'end' as const, label: 'Até', text: brDay(this.end()) || 'dd/mm/aaaa' },
  ]);
  private readonly tabDay = computed(() => {
    const view = this.view();
    const day = [this.focusDay(), this.start(), this.end()].find((d) => isDay(d) && monthOf(d) === view);
    return day ?? `${view}-01`;
  });
  protected readonly weeks = computed(() =>
    monthWeeks(this.view()).map((w) => w.map((iso) => (iso ? this.cell(iso) : null))),
  );

  ngOnInit(): void {
    const day = [this.start(), this.min()].find((d) => isDay(d));
    if (day) this.view.set(monthOf(day));
  }

  private isBlocked(iso: string): boolean {
    return this.blocked().some((b) => b.start <= iso && iso <= b.end);
  }

  private cell(iso: string): DayCell {
    const start = this.start();
    const end = this.mode() === 'range' ? this.end() : start;
    const range = isDay(start) && isDay(end) && end > start;
    const paid = this.isBlocked(iso);
    const mark = this.marks().has(iso);
    const off = paid || outOfBounds(iso, this.min(), this.max());
    const sel = iso === start || iso === end;
    const cls = [
      range && iso > start && iso < end ? 'in' : '',
      range && iso === start ? 's' : '',
      range && iso === end ? 'e' : '',
      sel ? 'on' : '',
      iso === this.today ? 'today' : '',
      off ? 'off' : '',
      paid ? 'paid' : '',
      mark ? 'mark' : '',
    ];
    const notes = [
      dayLabel(iso),
      paid ? this.blockedLabel().toLowerCase() : '',
      mark ? this.markedLabel().toLowerCase() : '',
    ];
    return {
      iso,
      day: Number(iso.slice(8)),
      label: notes.filter(Boolean).join(', '),
      cls: cls.filter(Boolean).join(' '),
      sel: range ? iso >= start && iso <= end : sel,
      off,
      tab: iso === this.tabDay(),
      today: iso === this.today,
    };
  }

  /** O campo tocado passa a ser a ponta em edição, com o mês dela à vista. */
  protected activate(end: RangeEnd): void {
    this.active.set(end);
    const day = end === 'start' ? this.start() : this.end();
    if (isDay(day)) this.view.set(monthOf(day));
  }

  protected shift(n: number): void {
    this.view.update((v) => shiftMonth(v, n));
  }

  protected pick(iso: string): void {
    if (this.isBlocked(iso) || outOfBounds(iso, this.min(), this.max())) return;
    this.focusDay.set(iso);
    if (this.mode() === 'day') {
      this.start.set(iso);
      return;
    }
    if (this.active() === 'end' && iso >= this.start()) {
      this.end.set(iso);
      return;
    }
    this.start.set(iso);
    if (this.end() < iso) this.end.set(iso);
    this.active.set('end');
  }

  protected onDayKey(event: KeyboardEvent, iso: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.pick(iso);
      return;
    }
    const next = dayForKey(event.key, event.shiftKey, iso);
    if (!next) return;
    event.preventDefault();
    this.view.set(monthOf(next));
    this.focusDay.set(next);
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus(),
      { injector: this.injector },
    );
  }
}
