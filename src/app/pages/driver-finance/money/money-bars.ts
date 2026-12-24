import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { PageCard } from '../../../components/core/page-card/page-card';
import type { MoneyBar } from './money.model';

/** "Quanto cada app rendeu" and "Para onde foi o dinheiro": one bar per name, the largest first. */
@Component({
  selector: 'app-money-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard],
  host: { class: 'block min-w-0' },
  template: `
    <app-page-card [title]="heading()">
      <div class="px-card pb-card sm:px-6">
        <p class="-mt-3 mb-4 text-sm text-fg-muted tabular-nums">{{ subtitle() }}</p>
        <ul class="m-0 list-none space-y-4 p-0">
          @for (bar of bars(); track bar.label) {
            <li>
              <p class="m-0 flex justify-between gap-3 text-base text-fg tabular-nums">
                <span class="min-w-0">{{ bar.label }}</span><span class="shrink-0">{{
                  bar.value
                }}</span>
              </p>
              <div class="mt-2 h-2 overflow-hidden rounded-full bg-chip-neutral" aria-hidden="true">
                <i
                  class="block h-full rounded-full"
                  [class]="tone() === 'in' ? 'bg-success-500' : 'bg-primary-500'"
                  [style.width.%]="bar.pct"
                ></i>
              </div>
            </li>
          } @empty {
            <li class="text-base text-fg-muted">Nada lançado neste período.</li>
          }
        </ul>
        @if (note(); as text) {
          <p class="mt-4 mb-0 text-base/6 text-fg-body">{{ text }}</p>
        }
      </div>
    </app-page-card>
  `,
})
export class MoneyBars {
  readonly heading = input.required<string>();
  readonly subtitle = input.required<string>();
  readonly bars = input.required<readonly MoneyBar[]>();
  /** What came in or what went out: the colour of the bars, never of the numbers. */
  readonly tone = input.required<'in' | 'out'>();
  readonly note = input<string | null>(null);
}
