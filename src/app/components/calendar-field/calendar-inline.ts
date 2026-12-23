import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';

import { UiNext } from '../../services/ui-next.service';
import { Calendar } from './calendar';
import { brDay, daysOf, isDay } from './calendar-math';

let nextId = 0;

export interface CalendarSpan {
  start: string;
  end: string;
}
type RangeEnd = 'start' | 'end';

/**
 * O calendário do app sempre aberto, para dentro de uma folha: o `app-calendar` com os campos "De"
 * e "Até" em cima.
 *
 * - `mode="range"`: os campos "De" e "Até" dizem qual ponta o próximo toque muda; escolhido o
 *   início, a vez passa para o fim. Um fim antes do início recomeça a escolha.
 * - `mode="day"`: um dia só, em `start`.
 * - `blocked`: dias que não se escolhem (já repassados). `marked`: dias com um sinal.
 */
@Component({
  selector: 'app-calendar-inline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Calendar],
  templateUrl: './calendar-inline.html',
  styleUrls: ['./calendar-field.css', './calendar-inline.css'],
  host: { '[class.next]': 'next()', '[class.split]': 'split()' },
})
export class CalendarInline {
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
  /** Folha de duas colunas (visual novo): a grade é a de quem usa, com o mês à esquerda. */
  readonly split = input(false);

  protected readonly id = `ci-${++nextId}`;
  protected readonly next = inject(UiNext).on;
  protected readonly active = signal<RangeEnd>('start');
  private readonly calendar = viewChild.required(Calendar);

  protected readonly blockedDays = computed(() => daysOf(this.blocked()));
  protected readonly markedDays = computed<ReadonlySet<string>>(() => new Set(this.marked()));
  protected readonly openAt = computed(
    () => [this.start(), this.min()].find((day) => isDay(day)) ?? '',
  );
  protected readonly ends = computed(() => [
    { end: 'start' as const, label: 'De', text: brDay(this.start()) || 'dd/mm/aaaa' },
    { end: 'end' as const, label: 'Até', text: brDay(this.end()) || 'dd/mm/aaaa' },
  ]);

  /** O campo tocado passa a ser a ponta em edição, com o mês dela à vista. */
  protected activate(end: RangeEnd): void {
    this.active.set(end);
    const day = end === 'start' ? this.start() : this.end();
    if (isDay(day)) this.calendar().show(day);
  }

  protected pick(iso: string): void {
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
}
