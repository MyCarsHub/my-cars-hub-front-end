import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Icon } from '../../components/core/icon/icon';
import type { IconName } from '../../components/core/icon/icon-set';

const BADGE = {
  green: 'bg-emerald-500 text-black',
  red: 'bg-rose-400 text-black',
  neutral: 'bg-surface-strong text-fg',
} as const;

/**
 * A folha de papel com o selo redondo: a nota anotada, o mês resolvido e os estados sem lista. O
 * selo é recortado por um anel da cor do cartão em volta (`ring`).
 */
@Component({
  selector: 'app-invoice-paper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: {
    'aria-hidden': 'true',
    class: 'relative block flex-none rounded-xl bg-white shadow-xl',
    '[class]': "small() ? 'h-26 w-21 rotate-4 px-2.5 py-3 mr-3' : 'h-37 w-30 px-3.5 py-4.5'",
  },
  template: `
    <span class="absolute right-0 top-0 size-6 rounded-tr-xl rounded-bl-lg bg-neutral-200"></span>
    @for (line of lines; track $index) {
      <span class="mb-2 block h-1.5 rounded-sm" [class]="line"></span>
    }
    <span
      class="absolute -bottom-3.5 -right-4 grid size-13 place-items-center rounded-full ring-6"
      [class]="badgeClass()"
      ><app-icon [name]="badge()" [size]="24"
    /></span>
  `,
})
export class InvoicePaper {
  readonly badge = input<IconName>('check');
  readonly tone = input<keyof typeof BADGE>('green');
  readonly ring = input<'surface' | 'green'>('surface');
  readonly small = input(false);

  protected readonly lines = [
    'w-7/10 bg-neutral-300',
    'bg-neutral-300',
    'w-14/25 bg-emerald-400',
    'bg-neutral-300',
    'w-7/10 bg-neutral-300',
    'w-3/5 bg-brand-blue',
  ];
  protected readonly badgeClass = computed(
    () => `${BADGE[this.tone()]} ${this.ring() === 'green' ? 'ring-emerald-700' : 'ring-surface'}`,
  );
}
