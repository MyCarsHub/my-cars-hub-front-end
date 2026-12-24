import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { resultsLabel } from './list-toolbar/list-toolbar';

/**
 * "3 ajustes" under a list that fits in one page (with more, the pager says it; with a filter on,
 * the toolbar does). New look only: it goes right after the `app-data-list` of the page.
 */
@Component({
  selector: 'app-list-count',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (shown()) {
      <p data-list-count class="mt-4 px-1 text-sm text-fg-subtle tabular-nums">{{ text() }}</p>
    }
  `,
})
export class ListCount {
  /** Records in the whole list; `null` = not known. */
  readonly total = input.required<number | null>();
  readonly totalPages = input.required<number>();
  readonly noun = input.required<readonly [string, string]>();
  /** Loading, failed or filtered: nothing to say here. */
  readonly quiet = input(false);

  protected readonly shown = computed(
    () => !this.quiet() && !!this.total() && this.totalPages() === 1,
  );
  protected readonly text = computed(() => resultsLabel(this.total() ?? 0, this.noun()));
}
