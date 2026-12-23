import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { OffenderRow } from './top-offenders-table';

/** More than this and the blocks no longer fit beside a name on a 360px phone. */
const MAX_BLOCKS = 5;

/**
 * New look of "Top ofensores": the name, the fines drawn as blocks (as many as the worst one has)
 * and the count. The row opens the vehicle or the driver, like the chip it replaces.
 */
@Component({
  selector: 'app-offender-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <ul class="-my-1.5 min-w-0">
      @for (row of drawn(); track row.source.id) {
        <li>
          <button
            type="button"
            data-offender-chip
            class="press flex min-h-11 w-full min-w-0 items-center gap-3 rounded-field text-left text-base/5 text-fg-body
                   focus-visible:outline-2 focus-visible:outline-primary-500"
            [attr.aria-label]="'Ver detalhes de ' + row.source.title + ', ' + row.source.count + (row.source.count === 1 ? ' multa' : ' multas')"
            (click)="pick.emit(row.source)"
          >
            <span class="min-w-0 flex-1 truncate">{{ row.source.title }}</span>
            <span class="flex shrink-0 gap-1" aria-hidden="true">
              @for (filled of row.blocks; track $index) {
                <i class="h-4 w-6 rounded-md" [class]="filled ? 'bg-primary-500' : 'bg-surface-strong/60'"></i>
              }
            </span>
            <b class="min-w-4 shrink-0 text-right font-semibold tabular-nums text-fg">{{ row.source.count }}</b>
          </button>
        </li>
      }
    </ul>
  `,
})
export class OffenderRows {
  readonly rows = input.required<readonly OffenderRow[]>();
  readonly pick = output<OffenderRow>();

  protected readonly drawn = computed(() => {
    const worst = Math.max(1, ...this.rows().map((r) => r.count));
    const total = Math.min(MAX_BLOCKS, worst);
    return this.rows().map((source) => {
      const filled = Math.max(1, Math.round((source.count / worst) * total));
      return { source, blocks: Array.from({ length: total }, (_, i) => i < filled) };
    });
  });
}
