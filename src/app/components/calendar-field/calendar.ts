import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';

import { UiNext } from '../../services/ui-next.service';
import { todayInBusinessTz } from '../../utils/business-clock';
import { Icon } from '../core/icon/icon';
import { CalendarJump } from './calendar-jump';
import {
  CALENDAR_WEEKDAYS,
  CALENDAR_WEEKDAYS_NEXT,
  addDays,
  clampDay,
  dayForKey,
  dayLabel,
  fullMonthWeeks,
  isDay,
  mondayIndex,
  monthDiff,
  monthOf,
  monthTitle,
  monthWeeks,
  outOfBounds,
  shiftMonth,
  weekdayIndex,
} from './calendar-math';

let nextId = 0;

interface DayCell {
  iso: string;
  day: number;
  label: string;
  cls: string;
  sel: boolean;
  off: boolean;
  tab: boolean;
  today: boolean;
  /** Dia do mês vizinho: só desenho, não se escolhe nem se lê. */
  out: boolean;
}
interface MonthGrid {
  ym: string;
  title: string;
  weeks: (DayCell | null)[][];
}

/**
 * O calendário aberto, sem campo: um ou dois meses, setas e teclado. O `app-calendar-field` o abre
 * num painel ou numa folha; uma tela que mostra o calendário direto ("Mudar datas", "Dia do Pix")
 * usa este. `value` é `model()` em `yyyy-MM-dd`.
 *
 * - `rangeStart` / `rangeEnd` pintam o período até (ou a partir de) o valor.
 * - `doneDays` = faixa verde; `markedDays` = traço azul; cada um traz a própria legenda. São
 *   informação: para impedir a escolha, passe os dias também em `blockedDays`.
 * - `controlled`: o toque só sai em `(picked)` e quem usa decide o que muda; o período inteiro conta
 *   como escolhido, o mês para no limite e o calendário nasce em `openAt`.
 * - Visual novo: o título abre anos e meses (`app-calendar-jump`).
 * - Teclado do padrão de calendário do APG: setas (dia/semana), Home/End (semana),
 *   PageUp/PageDown (mês), Enter/Espaço escolhem.
 */
@Component({
  selector: 'app-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CalendarJump, Icon],
  templateUrl: './calendar.html',
  styleUrl: './calendar.css',
  host: { '[class.next]': 'next()', '[class.two]': 'months() === 2' },
})
export class Calendar implements OnInit {
  /** yyyy-MM-dd */
  readonly value = model('');
  readonly min = input<string | null>(null);
  readonly max = input<string | null>(null);
  /** Início do período, quando o valor é o fim. */
  readonly rangeStart = input<string | null>(null);
  /** Fim do período, quando o valor é o começo. */
  readonly rangeEnd = input<string | null>(null);
  readonly months = input<1 | 2>(1);
  /** Dias que não podem ser escolhidos, além dos fora de `min` e `max`. */
  readonly blockedDays = input<ReadonlySet<string> | null>(null);
  readonly doneDays = input<ReadonlySet<string> | null>(null);
  readonly doneLabel = input('Já repassado');
  readonly markedDays = input<ReadonlySet<string> | null>(null);
  readonly markedLabel = input('Dia em que entrou aluguel');
  /** Leva o foco ao dia ao aparecer. `false` para o calendário que já nasce na tela. */
  readonly focusOnOpen = input(true);
  readonly controlled = input(false, { transform: booleanAttribute });
  /** O dia cujo mês aparece primeiro, no `controlled`. */
  readonly openAt = input('');
  readonly picked = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly next = inject(UiNext).on;

  protected readonly id = `cal-${++nextId}`;
  protected readonly weekdays = computed(() =>
    this.next() ? CALENDAR_WEEKDAYS_NEXT : CALENDAR_WEEKDAYS,
  );
  /** Primeiro mês visível (`yyyy-MM`). */
  protected readonly view = signal('');
  /** Anos e meses no lugar dos dias: de que mês saiu, e em que coluna ele estava. */
  protected readonly jump = signal<{ ym: string; column: number } | null>(null);
  /** O dia com o foco do teclado. */
  protected readonly focusDay = signal('');
  /** "Hoje" no fuso do negócio, lido ao abrir (uma tela aberta de um dia para o outro). */
  private readonly today = signal(todayInBusinessTz());

  /** O dia que recebe o Tab: o do foco (ou uma ponta), se está à vista; senão o primeiro do mês. */
  private readonly tabDay = computed(() => {
    const v = this.view();
    const ends = this.controlled() ? [this.rangeStart(), this.value()] : [];
    const day = [this.focusDay(), ...ends].find((iso) => {
      const d = isDay(iso) ? monthDiff(v, monthOf(iso)) : -1;
      return d >= 0 && d < this.months();
    });
    return day ?? `${v}-01`;
  });
  protected readonly canNext = computed(() => {
    const max = this.max();
    return !this.controlled() || !max || this.view() < monthOf(max);
  });

  /** As duas pontas a pintar; `null` = não há período. */
  private readonly range = computed<readonly [string, string] | null>(() => {
    const start = this.rangeStart() ?? this.value();
    const end = this.rangeStart() ? this.value() : this.rangeEnd();
    return isDay(start) && isDay(end) && end > start ? [start, end] : null;
  });

  protected readonly grids = computed<MonthGrid[]>(() => {
    const first = this.view();
    if (!first) return [];
    return Array.from({ length: this.months() }, (_, i) => {
      const ym = shiftMonth(first, i);
      const weeks = this.next() ? fullMonthWeeks(ym) : monthWeeks(ym);
      return {
        ym,
        title: this.next() ? monthTitle(ym).replace(' ', ' de ') : monthTitle(ym),
        weeks: weeks.map((w) => w.map((iso) => (iso ? this.cell(iso, ym) : null))),
      };
    });
  });

  ngOnInit(): void {
    if (this.controlled()) {
      this.show(this.openAt());
      return;
    }
    const value = this.value();
    const start = this.rangeStart();
    const base = isDay(value) ? value : isDay(start) && start > this.today() ? start : this.today();
    const focus = clampDay(base, this.min(), this.max());
    this.focusDay.set(focus);
    const fm = monthOf(focus);
    let view = fm;
    if (this.months() === 2 && isDay(start)) {
      const sm = monthOf(start);
      const d = monthDiff(sm, fm);
      view = d === 0 || d === 1 ? sm : d > 1 ? shiftMonth(fm, -1) : fm;
    }
    this.view.set(view);
    if (this.focusOnOpen()) this.focusCell();
  }

  /** Traz à vista o mês do dia. */
  show(iso: string): void {
    this.view.set(monthOf(isDay(iso) ? iso : this.today()));
  }

  private isOff(iso: string): boolean {
    return outOfBounds(iso, this.min(), this.max()) || !!this.blockedDays()?.has(iso);
  }

  private weekIndex(iso: string): number {
    return this.next() ? mondayIndex(iso) : weekdayIndex(iso);
  }

  private cell(iso: string, ym: string): DayCell {
    const out = monthOf(iso) !== ym;
    const isDone = !!this.doneDays()?.has(iso);
    const marked = !out && !!this.markedDays()?.has(iso);
    const off = this.isOff(iso);
    const today = iso === this.today();
    const label = [dayLabel(iso)];
    if (isDone) label.push(this.doneLabel().toLowerCase());
    if (marked) label.push(this.markedLabel().toLowerCase());
    return {
      iso,
      day: Number(iso.slice(8)),
      label: label.join(', '),
      cls: [
        ...(out ? ['out'] : this.choiceClasses(iso)),
        today && !out && 'today',
        off && 'off',
        ...this.markClasses(iso, isDone, marked),
      ]
        .filter(Boolean)
        .join(' '),
      sel: this.isChosen(iso) && !out,
      off,
      tab: !out && iso === this.tabDay(),
      today,
      out,
    };
  }

  private markClasses(iso: string, isDone: boolean, marked: boolean): (string | false)[] {
    if (!this.next()) return [isDone && 'paid', marked && 'mark'];
    const done = this.doneDays();
    return [
      isDone && 'dn',
      isDone && !done?.has(addDays(iso, -1)) && 'dns',
      isDone && !done?.has(addDays(iso, 1)) && 'dne',
      marked && 'mk',
    ];
  }

  private isChosen(iso: string): boolean {
    if (!this.controlled()) return iso === this.value();
    const range = this.range();
    if (!range) return this.choiceClasses(iso).includes('on');
    return iso >= range[0] && iso <= range[1];
  }

  private choiceClasses(iso: string): string[] {
    const range = this.range();
    const cls: string[] = [];
    if (range && iso > range[0] && iso < range[1]) cls.push('in');
    if (range && iso === range[0]) cls.push('s');
    if (range && iso === range[1]) cls.push('e');
    if (
      [this.value(), this.rangeStart(), this.rangeEnd()].some((end) => isDay(end) && end === iso)
    ) {
      cls.push('on');
    }
    return cls;
  }

  // ------------------------------------------------------------------ navegação
  protected prevMonth(): void {
    this.view.update((v) => shiftMonth(v, -1));
  }

  protected nextMonth(): void {
    this.view.update((v) => shiftMonth(v, 1));
  }

  /** Volta aos dias com `ym` na coluna de onde o salto saiu. */
  protected land(ym: string, column: number): void {
    this.view.set(shiftMonth(ym, -column));
    this.jump.set(null);
    this.focusCell();
  }

  protected pick(iso: string): void {
    if (this.isOff(iso)) return;
    if (!this.controlled()) this.value.set(iso);
    this.focusDay.set(iso);
    this.picked.emit(iso);
  }

  protected onDayKey(event: KeyboardEvent, iso: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.pick(iso);
      return;
    }
    const next = dayForKey(event.key, event.shiftKey, iso, (day) => this.weekIndex(day));
    if (!next) return;
    event.preventDefault();
    this.moveFocus(next);
  }

  private moveFocus(iso: string): void {
    const m = monthOf(iso);
    const d = monthDiff(this.view(), m);
    if (d < 0) this.view.set(m);
    else if (d >= this.months()) this.view.set(shiftMonth(m, -(this.months() - 1)));
    this.focusDay.set(iso);
    this.focusCell();
  }

  private focusCell(): void {
    afterNextRender(
      () => {
        const day = this.tabDay();
        this.host.nativeElement.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus();
      },
      { injector: this.injector },
    );
  }
}
