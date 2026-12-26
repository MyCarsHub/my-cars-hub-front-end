import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Icon } from '../../../../components/core/icon/icon';
import { PAPER, PAPER_SOFT } from './access-look';
import type { AccessChange } from './access-set';

/** "Aluguéis: só vê > pode mexer", one line for each difference. */
@Component({
  selector: 'app-access-changes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'block' },
  template: `
    <ul class="space-y-3 p-4" [class]="paper">
      @for (change of changes(); track change.key) {
        <li data-access-change>
          <p class="text-base">{{ change.name }}</p>
          <p class="flex flex-wrap items-center gap-1.5 text-sm">
            <span [class]="soft">{{ change.from }}</span>
            <app-icon name="chevron-right" [size]="16" [class]="soft" />
            <span class="sr-only">passa a ser</span>
            <span [class]="change.gains ? 'text-emerald-700' : 'text-rose-700'">{{
              change.to
            }}</span>
          </p>
        </li>
      }
    </ul>
  `,
})
export class AccessChanges {
  readonly changes = input.required<readonly AccessChange[]>();

  protected readonly paper = PAPER;
  protected readonly soft = PAPER_SOFT;
}
