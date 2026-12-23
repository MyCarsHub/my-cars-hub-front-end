import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { initials } from '../../../utils/owners-view';
import { CHOICE_FILL } from '../selection-marker/selection-marker';

/** The 48px circle with a person's initials: the picture of a row about someone. Decorative. */
@Component({
  selector: 'app-initials',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    class: `grid size-12 place-items-center rounded-full text-sm font-semibold text-fg ${CHOICE_FILL}`,
  },
  template: `{{ letters() }}`,
})
export class Initials {
  readonly name = input.required<string>();
  protected readonly letters = computed(() => initials(this.name()));
}
