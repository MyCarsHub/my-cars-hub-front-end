import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

import type { StatusDay, StatusLevel } from '../../types/status.types';
import { dayLabel } from './status.copy';

/** A altura também diz o estado, para quem não separa as cores: quanto pior o dia, mais baixa. */
export const DAY_BAR: Record<StatusLevel, string> = {
  OPERATIONAL: 'h-full bg-success-500',
  SLOW: 'h-3/5 bg-amber-300',
  DOWN: 'h-1/3 bg-rose-500',
  UNKNOWN: 'h-1.5 bg-fg/25',
};

/**
 * O histórico de uma parte, uma barrinha por dia. Barrinhas de 2px não são alvo de toque: a faixa
 * inteira é UM controle, como o do gráfico da Bolsa no iPhone. Passar o dedo, o mouse ou as setas
 * anda pelos dias, e o dia escolhido aparece escrito logo acima, sem empurrar o cartão.
 */
@Component({
  selector: 'app-status-days',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block' },
  template: `
    <div
      role="slider"
      tabindex="0"
      data-days
      class="flex h-11 pt-3 cursor-pointer touch-pan-y items-end rounded-lg select-none focus-visible:outline-2
             focus-visible:outline-offset-4 focus-visible:outline-brand-blue"
      [class]="days().length > 45 ? 'gap-[1.5px]' : 'gap-1'"
      [attr.aria-label]="'Histórico por dia de ' + name()"
      aria-valuemin="1"
      [attr.aria-valuemax]="days().length"
      [attr.aria-valuenow]="current() + 1"
      [attr.aria-valuetext]="currentText()"
      (pointerdown)="point($event)"
      (pointermove)="point($event)"
      (pointerleave)="leave($event)"
      (keydown)="step($event)"
      (blur)="picked.set(null)"
    >
      @for (day of days(); track day.date; let i = $index) {
        <span
          data-day
          [attr.data-level]="day.status"
          class="min-w-0 flex-1 rounded-full transition-opacity duration-150 motion-reduce:transition-none"
          [class]="bar[day.status]"
          [class.opacity-35]="picked() !== null && picked() !== i"
        ></span>
      }
    </div>
    @if (picked() !== null) {
      <span
        data-picked-day
        aria-hidden="true"
        class="pointer-events-none absolute bottom-full z-10 w-max max-w-full rounded-xl bg-white px-3 py-1 text-sm text-black
               tabular-nums"
        [style.left.%]="spot()"
        [style.transform]="'translateX(-' + spot() + '%)'"
        >{{ currentText() }}</span
      >
    }
  `,
})
export class StatusDays {
  readonly days = input.required<readonly StatusDay[]>();
  readonly name = input.required<string>();

  protected readonly bar = DAY_BAR;
  /** Outra janela, outros dias: o escolhido se perde. A atualização de cada minuto traz os mesmos. */
  private readonly window = computed(() => {
    const days = this.days();
    return `${days[0]?.date} ${days.at(-1)?.date} ${days.length}`;
  });
  protected readonly picked = linkedSignal<string, number | null>({
    source: this.window,
    computation: () => null,
  });

  /** O dia lido: o escolhido, ou hoje. */
  protected readonly current = computed(() => this.picked() ?? this.days().length - 1);
  /** Onde a etiqueta para, de 0 a 100: a mesma conta a segura dentro do cartão nas duas pontas. */
  protected readonly spot = computed(
    () => (this.current() / Math.max(1, this.days().length - 1)) * 100,
  );
  protected readonly currentText = computed(() => {
    const day = this.days()[this.current()];
    return day ? dayLabel(day) : 'Sem registro';
  });

  protected point(event: PointerEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const count = this.days().length;
    if (box.width === 0 || count === 0) return;
    const at = Math.floor(((event.clientX - box.left) / box.width) * count);
    this.picked.set(Math.min(count - 1, Math.max(0, at)));
  }

  /** O mouse saiu: volta ao normal. No toque o dia fica, senão sumiria ao levantar o dedo. */
  protected leave(event: PointerEvent): void {
    if (event.pointerType === 'mouse') this.picked.set(null);
  }

  protected step(event: KeyboardEvent): void {
    const last = this.days().length - 1;
    const at = this.current();
    const to: Record<string, number> = {
      ArrowLeft: at - 1,
      ArrowDown: at - 1,
      ArrowRight: at + 1,
      ArrowUp: at + 1,
      PageDown: at - 7,
      PageUp: at + 7,
      Home: 0,
      End: last,
    };
    const next = to[event.key];
    if (next === undefined || last < 0) return;
    event.preventDefault();
    this.picked.set(Math.min(last, Math.max(0, next)));
  }
}
