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
  output,
  signal,
} from '@angular/core';

import { Icon } from '../core/icon/icon';
import { monthName, monthOf } from './calendar-math';

/** Anos por página: quatro linhas de três, a altura do mês que eles substituem. */
const PAGE = 12;

interface Tile {
  value: string;
  text: string;
  label: string;
  on: boolean;
  off: boolean;
}

/**
 * O salto do `app-calendar`: tocar "Dezembro de 2026" troca os dias pelos anos; o ano abre os meses
 * dele, e o mês volta aos dias. Uma data de anos atrás sai em quatro toques, não em um por mês.
 * Só existe dentro do calendário, então vale para todo campo e folha que mostra um.
 */
@Component({
  selector: 'app-calendar-jump',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
    <div class="flex min-h-11 items-center justify-between px-2 pb-2">
      <button
        type="button"
        class="press -mx-2 flex min-h-11 items-center gap-1 rounded-inner px-2 text-lg font-semibold text-fg
               focus-visible:outline-2 focus-visible:outline-primary-400"
        aria-expanded="true"
        data-jump-title
        [attr.aria-label]="year() ? year() + ', escolher outro ano' : title() + ', voltar aos dias'"
        (click)="back()"
      >
        {{ title() }}
        <app-icon name="chevron-down" class="rotate-180 text-fg-muted" />
      </button>
      @if (!year()) {
        <span class="flex rounded-full bg-fg/[0.07]">
          <button type="button" [class]="arrow" aria-label="Anos anteriores" (click)="turn(-1)">
            <app-icon name="chevron-left" />
          </button>
          <button type="button" [class]="arrow" aria-label="Próximos anos" (click)="turn(1)">
            <app-icon name="chevron-right" />
          </button>
        </span>
      }
    </div>
    <div
      class="grid min-h-72 auto-rows-fr grid-cols-3 gap-1"
      role="group"
      [attr.aria-label]="year() ? 'Mês de ' + year() : 'Ano'"
    >
      @for (t of tiles(); track t.value) {
        <button
          type="button"
          class="press min-h-11 rounded-inner text-base tabular-nums disabled:cursor-not-allowed disabled:opacity-35
                 focus-visible:outline-2 focus-visible:outline-primary-400"
          [class]="t.on ? 'bg-fg font-semibold text-surface' : 'text-fg enabled:hover:bg-fg/[0.07]'"
          [attr.aria-pressed]="t.on"
          [attr.aria-label]="t.label"
          [disabled]="t.off"
          (click)="choose(t.value)"
        >
          {{ t.text }}
        </button>
      }
    </div>
  `,
})
export class CalendarJump implements OnInit {
  /** O mês à vista (`yyyy-MM`). */
  readonly from = input.required<string>();
  /** yyyy-MM-dd */
  readonly min = input<string | null>(null);
  readonly max = input<string | null>(null);

  /** O mês escolhido (`yyyy-MM`). */
  readonly chosen = output<string>();
  /** Voltou aos dias sem escolher. */
  readonly left = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly arrow =
    'press grid size-11 place-items-center rounded-full text-fg focus-visible:outline-2 focus-visible:outline-primary-400';

  private readonly firstYear = signal(0);
  /** O ano escolhido; vazio enquanto se escolhe o ano. */
  protected readonly year = signal('');

  protected readonly title = computed(
    () => this.year() || `${this.firstYear()} a ${this.firstYear() + PAGE - 1}`,
  );

  protected readonly tiles = computed<Tile[]>(() => {
    const year = this.year();
    return Array.from({ length: PAGE }, (_, i) => {
      const value = year ? `${year}-${String(i + 1).padStart(2, '0')}` : `${this.firstYear() + i}`;
      const name = year ? monthName(value) : value;
      return {
        value,
        text: year ? name.slice(0, 3) : value,
        label: year ? `${name} de ${year}` : value,
        on: this.from().startsWith(value),
        off: this.isOff(value),
      };
    });
  });

  ngOnInit(): void {
    // O ano à vista fica na última linha: quem salta quase sempre vai para trás.
    this.firstYear.set(Number(this.from().slice(0, 4)) - PAGE + 1);
    this.focusChoice();
  }

  protected turn(pages: number): void {
    this.firstYear.update((first) => first + pages * PAGE);
  }

  protected choose(value: string): void {
    if (this.year()) {
      this.chosen.emit(value);
      return;
    }
    this.year.set(value);
    this.focusChoice();
  }

  protected back(): void {
    if (!this.year()) {
      this.left.emit();
      return;
    }
    this.year.set('');
    this.focusChoice();
  }

  /** `value` é um ano ou um mês; o texto `yyyy` / `yyyy-MM` ordena como data. */
  private isOff(value: string): boolean {
    const min = this.min();
    const max = this.max();
    const size = value.length;
    return (
      (!!min && value < monthOf(min).slice(0, size)) ||
      (!!max && value > monthOf(max).slice(0, size))
    );
  }

  private focusChoice(): void {
    afterNextRender(
      () => {
        const tiles = this.host.nativeElement;
        const target =
          tiles.querySelector<HTMLElement>('[aria-pressed="true"]:enabled') ??
          tiles.querySelector<HTMLElement>('[aria-pressed]:enabled') ??
          tiles.querySelector<HTMLElement>('[data-jump-title]');
        target?.focus();
      },
      { injector: this.injector },
    );
  }
}
