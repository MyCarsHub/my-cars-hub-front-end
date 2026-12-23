import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { formatBRL } from '../../types/dashboard.types';
import { Icon } from '../core/icon/icon';
import { splitFigure } from '../kpi-card/kpi-figure';

/** `due`: falta sair. `paid`: já saiu. `none`: não há o que repassar. */
export type PayoutHeroState = 'due' | 'paid' | 'none';

/**
 * O cartão grande do repasse no visual novo: título, valor e o que a página puser embaixo. Laranja
 * enquanto falta sair; repassado, o mesmo rosto do cartão "Já repassado" da lista (branco, letra
 * preta, o certo no círculo verde), para pago e a pagar não se parecerem; sem nada a repassar, quieto.
 */
@Component({
  selector: 'app-payout-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
    <section
      class="enter-up relative rounded-card p-card lg:p-8"
      [class]="FACES[state()]"
      [attr.aria-labelledby]="titleId()"
      [attr.data-payout-hero]="state()"
    >
      @if (state() === 'paid') {
        <span
          class="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-emerald-700 text-white lg:right-6 lg:top-6 lg:size-12"
          aria-hidden="true"
          data-payout-hero-check
        >
          <app-icon name="check" [size]="24" />
        </span>
      }
      <h2 [id]="titleId()" class="text-base font-normal" [class.pr-12]="state() === 'paid'">{{ title() }}</h2>
      <p
        class="mt-1.5 text-[length:calc(var(--text-figure)*7/6)] leading-figure font-medium tracking-figure tabular-nums whitespace-nowrap"
        data-payout-hero-value
      >
        <span class="text-unit tracking-normal">{{ figure().sign }}{{ figure().lead }}</span
        >{{ figure().main }}<span class="text-unit tracking-normal">{{ figure().tail }}</span>
      </p>
      <ng-content />
    </section>
  `,
})
export class PayoutHero {
  readonly titleId = input.required<string>();
  readonly title = input.required<string>();
  /** O valor pronto do back. */
  readonly cents = input.required<number>();
  readonly state = input<PayoutHeroState>('due');

  protected readonly FACES: Record<PayoutHeroState, string> = {
    due: 'bg-primary-500 text-white',
    paid: 'bg-white text-black',
    none: 'bg-surface text-fg',
  };

  protected readonly figure = computed(() => splitFigure(formatBRL(this.cents())));
}
