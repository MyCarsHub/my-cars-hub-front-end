import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { PAPER_SOFT } from './access-look';
import type { AccessCount as Count } from './access-set';

/** "5 pode mexer, 6 só vê" in big numbers, and one block for each area in the colour of its level. */
@Component({
  selector: 'app-access-count',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <dl class="flex gap-8">
      @for (part of parts(); track part.word) {
        <div class="flex flex-col-reverse">
          <dt class="text-sm" [class]="soft">{{ part.word }}</dt>
          <dd class="text-4xl font-light tracking-tight tabular-nums">{{ part.total }}</dd>
        </div>
      }
    </dl>
    <div class="mt-2.5 flex gap-1" aria-hidden="true">
      @for (colour of blocks(); track $index) {
        <span class="h-2.5 flex-1 rounded-full" [class]="colour"></span>
      }
    </div>
  `,
})
export class AccessCount {
  readonly count = input.required<Count>();

  protected readonly soft = PAPER_SOFT;
  protected readonly parts = computed(() => {
    const { manage, view, none } = this.count();
    return [
      { word: 'pode mexer', total: manage, colour: 'bg-emerald-700' },
      { word: 'só vê', total: view, colour: 'bg-brand-blue' },
      { word: 'não vê', total: none, colour: 'bg-neutral-300' },
    ].filter((part) => part.total > 0);
  });
  protected readonly blocks = computed(() =>
    this.parts().flatMap((part) => Array.from({ length: part.total }, () => part.colour)),
  );
}
