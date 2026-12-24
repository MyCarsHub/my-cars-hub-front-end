import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

/** Mais que isto não cabe na largura do celular: os blocos passam a ser uma proporção. */
const MAX_BLOCKS = 24;

/**
 * Um bloco por unidade ("12 veículos", "15 de 25 vagas"), da cor do texto de onde está: cheio até
 * `on`, vazado no resto. Quando `on` cresce, os novos enchem um depois do outro. É desenho: o
 * número precisa estar escrito ao lado. A altura vem de quem usa (`class="h-6.5"`).
 */
@Component({
  selector: 'app-unit-blocks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid auto-cols-fr grid-flow-col gap-1', 'aria-hidden': 'true' },
  template: `
    @for (block of blocks(); track block.at) {
      <i class="relative block rounded-[0.3125rem] bg-current/14">
        @if (block.on) {
          <b
            class="absolute inset-0 rounded-[inherit] bg-current"
            [class.fills]="block.delay !== null"
            [style.animation-delay.ms]="block.delay"
          ></b>
        }
      </i>
    }
  `,
  styles: `
    @media (prefers-reduced-motion: no-preference) {
      .fills {
        animation: unit-block-fill 360ms var(--ease-ios) both;
      }
    }
    @keyframes unit-block-fill {
      from {
        opacity: 0;
        transform: scaleY(0.2);
      }
      50% {
        opacity: 1;
        transform: scaleY(1.22);
      }
    }
  `,
})
export class UnitBlocks {
  readonly total = input.required<number>();
  readonly on = input(0);
  readonly max = input(MAX_BLOCKS);
  /** Entre um bloco novo e o seguinte. */
  readonly stagger = input(62);

  private readonly drawn = computed(() => Math.min(this.total(), this.max()));
  private readonly filled = linkedSignal<number, { now: number; from: number | null }>({
    source: () => {
      if (this.total() <= this.max()) return Math.min(this.on(), this.total());
      const part = Math.round((this.on() / this.total()) * this.max());
      return this.on() > 0 ? Math.max(1, part) : 0;
    },
    computation: (now, previous) => ({ now, from: previous ? previous.value.now : null }),
  });

  protected readonly blocks = computed(() => {
    const { now, from } = this.filled();
    return Array.from({ length: this.drawn() }, (_, at) => ({
      at,
      on: at < now,
      delay: from !== null && at >= from ? (at - from) * this.stagger() : null,
    }));
  });
}
