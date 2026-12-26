import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Icon } from '../../../components/core/icon/icon';
import type { IconName } from '../../../components/core/icon/icon-set';
import type { ChangeView } from './history-view';

/** The disc of an act: the opposite of the page for money, a quiet one for the rest. */
@Component({
  selector: 'app-history-disc',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: {
    'aria-hidden': 'true',
    class: 'grid size-12 shrink-0 place-items-center rounded-full',
    '[class]': "money() ? 'bg-fg text-canvas' : 'bg-surface-strong text-fg'",
  },
  template: `<app-icon [name]="icon()" [size]="20" />`,
})
export class HistoryDisc {
  readonly icon = input.required<IconName>();
  readonly money = input(false);
}

/** "De R$ 650,00 para R$ 600,00": the two values stand out from the words around them. */
@Component({
  selector: 'app-history-change',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'text-fg-muted tabular-nums wrap-anywhere' },
  template: `
    @if (change().from !== null) {
      De <b class="font-medium text-fg">{{ change().from }}</b> para
      <b class="font-medium text-fg">{{ change().to }}</b>
    } @else {
      {{ change().words }}
    }
    {{ change().more }}
  `,
})
export class HistoryChangeText {
  readonly change = input.required<ChangeView>();
}
