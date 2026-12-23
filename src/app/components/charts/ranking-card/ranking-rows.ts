import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Initials } from '../../core/initials/initials';
import {
  VehicleThumb,
  type VehicleThumbSource,
} from '../../vehicles/vehicle-thumb/vehicle-thumb';

export interface RankingLine {
  readonly id: string;
  readonly name: string;
  readonly sub?: string;
  readonly value: string;
  readonly short?: string;
  readonly amount?: number;
  readonly picture?: VehicleThumbSource;
  readonly rank: number;
}

/**
 * New look of the ranking: vehicles are their picture with a bar under the name (`bars`), people
 * are their initials with the first one painted (`people`).
 */
@Component({
  selector: 'app-ranking-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Initials, VehicleThumb],
  host: { class: 'block min-w-0' },
  template: `
    @if (kind() === 'bars') {
      <ol data-rank-bars class="space-y-3">
        @for (row of rows(); track row.id; let i = $index) {
          <li data-rank-row class="flex min-w-0 items-center gap-3">
            @if (row.picture; as picture) {
              <app-vehicle-thumb class="h-11.5! w-14.5! shrink-0 rounded-field!" [vehicle]="picture" />
            }
            <div class="min-w-0 flex-1">
              <p class="flex justify-between gap-2 text-base/5 text-fg">
                <span class="min-w-0 truncate" [title]="row.name"><span class="sr-only">{{ row.rank }}º lugar, </span>{{ row.name }}</span>
                <span class="shrink-0 tabular-nums" [title]="row.value" [attr.aria-hidden]="row.short ? 'true' : null">{{ row.short ?? row.value }}</span>
                @if (row.short) {
                  <span class="sr-only">{{ row.value }}</span>
                }
              </p>
              <span
                aria-hidden="true"
                class="mt-2 block h-1.5 min-w-1.5 rounded-full"
                [class]="i === 0 ? 'bg-primary-500' : 'bg-rule-contrast'"
                [style.width.%]="shares()[i]"
              ></span>
            </div>
          </li>
        }
      </ol>
    } @else {
      <ol data-rank-podium class="space-y-2">
        @for (row of rows(); track row.id; let first = $first) {
          <li
            data-rank-row
            class="flex min-h-13 min-w-0 items-center gap-3 rounded-full pr-5 pl-1.5 text-base/5"
            [class]="first ? 'bg-black text-white dark:bg-white dark:text-black' : 'text-fg'"
          >
            <app-initials class="size-10! shrink-0" [name]="row.name" />
            <span class="min-w-0 flex-1 truncate" [title]="row.name"><span class="sr-only">{{ row.rank }}º lugar, </span>{{ row.name }}</span>
            <span class="shrink-0 tabular-nums" [class.font-bold]="first">{{ row.value }}</span>
          </li>
        }
      </ol>
    }
  `,
})
export class RankingRows {
  readonly rows = input.required<readonly RankingLine[]>();
  readonly kind = input<'bars' | 'people'>('people');

  protected readonly shares = computed(() => {
    const top = Math.max(0, ...this.rows().map((r) => r.amount ?? 0));
    return this.rows().map((r) => (top > 0 ? ((r.amount ?? 0) / top) * 100 : 0));
  });
}
