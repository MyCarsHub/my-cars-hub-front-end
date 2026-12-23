import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Icon } from '../icon/icon';

/**
 * O número de um cartão de cadastro, no lugar do ícone dele; pronto, vira o visto verde.
 *
 *   <app-page-card title="Identidade"><app-step-mark cardIcon [step]="1" [done]="ok()" />…
 */
@Component({
  selector: 'app-step-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: {
    class:
      'grid size-9 flex-none place-items-center rounded-full text-base transition-colors duration-change motion-reduce:transition-none',
    '[class]': "done() ? 'bg-emerald-700 text-white' : 'bg-surface-strong text-fg'",
    'aria-hidden': 'true',
    '[attr.data-step-done]': 'done()',
  },
  template: `
    @if (done()) {
      <app-icon name="check" [size]="20" />
    } @else {
      {{ step() }}
    }
  `,
})
export class StepMark {
  readonly step = input.required<number>();
  readonly done = input(false);
}
