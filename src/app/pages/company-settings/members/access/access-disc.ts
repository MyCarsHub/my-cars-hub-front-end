import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Icon } from '../../../../components/core/icon/icon';
import type { IconName } from '../../../../components/core/icon/icon-set';
import type { AccessLevel } from '../../../../types/staff-access-options.types';

/** The icon of an area in the colour of its level. Decoration: the level is always in words too. */
@Component({
  selector: 'app-access-disc',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { 'aria-hidden': 'true', '[class]': 'look()' },
  template: `<app-icon [name]="icon()" [size]="20" />`,
})
export class AccessDisc {
  readonly icon = input.required<IconName>();
  readonly level = input.required<AccessLevel>();

  protected readonly look = computed(() => {
    const base = 'grid size-10 shrink-0 place-items-center rounded-full ';
    if (this.level() === 'VIEW') return base + 'bg-brand-blue text-on-brand-blue';
    if (this.level() === 'NONE') return base + 'ring-1 ring-inset ring-edge-field text-fg-subtle';
    return base + 'bg-emerald-700 text-white';
  });
}
