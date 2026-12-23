import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { initials } from '../../../utils/owners-view';

const LINK_WORDS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

/** First and second names ("Anderson Exemplo da Silva" = AE), as in the drawing of the list. */
const firstNames = (name: string): string =>
  name
    .split(/\s+/)
    .filter((word) => word && !LINK_WORDS.has(word.toLowerCase()))
    .slice(0, 2)
    .join(' ');

/** The 48px circle with a person's initials: the picture of a row about someone. Decorative. */
@Component({
  selector: 'app-initials',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    class:
      'grid size-12 place-items-center rounded-full text-sm font-semibold text-fg bg-surface-strong',
  },
  template: `{{ letters() }}`,
})
export class Initials {
  readonly name = input.required<string>();
  protected readonly letters = computed(() => initials(firstNames(this.name())));
}
