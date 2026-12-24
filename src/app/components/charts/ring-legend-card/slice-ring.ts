import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** A slice as the card already prepared it: value as text and its share of the total. */
export interface SliceRow {
  readonly label: string;
  readonly value: number;
  readonly color: string;
  readonly text: string;
  readonly pct: number;
}

const RADIUS = 52;
const LENGTH = 2 * Math.PI * RADIUS;
/** The stroke has round ends, so the arc is this much shorter and starts half of it later. */
const GAP = 14;

export interface Arc {
  readonly color: string;
  readonly dash: string;
  readonly offset: number;
}

/** Pure: one arc per slice with something in it; a slice alone closes the circle. */
export function arcsOf(rows: readonly Pick<SliceRow, 'value' | 'color'>[]): Arc[] {
  const live = rows.filter((r) => r.value > 0);
  const total = live.reduce((t, r) => t + r.value, 0);
  if (live.length === 1) return [{ color: live[0].color, dash: `${LENGTH} 0`, offset: 0 }];
  let start = 0;
  return live.map((r) => {
    const share = (r.value / total) * LENGTH;
    const arc = {
      color: r.color,
      dash: `${Math.max(0.1, share - GAP).toFixed(1)} 999`,
      offset: -(start + GAP / 2),
    };
    start += share;
    return arc;
  });
}

/**
 * New look of the ring card: loose round arcs, the total in the middle and the legend beside it
 * (under it when the card is too narrow for both). Money takes more room than a count, so it goes
 * beside the ring only in a wider card and keeps the percent in the row, as today.
 */
@Component({
  selector: 'app-slice-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: '@container flex min-w-0 flex-1 flex-col justify-center' },
  template: `
    <div data-ring-body class="flex min-w-0 flex-col items-center gap-5" [class]="long() ? '@[26rem]:flex-row' : '@[16.5rem]:flex-row'">
      <span data-ring role="img" class="ring-in relative size-32 shrink-0" [attr.aria-label]="summary()">
        <svg viewBox="0 0 120 120" class="absolute inset-0 size-full -rotate-90" fill="none" aria-hidden="true">
          @if (!arcs().length) {
            <circle cx="60" cy="60" r="52" stroke-width="9" class="stroke-surface-strong" />
          }
          @for (arc of arcs(); track $index) {
            <circle
              cx="60"
              cy="60"
              r="52"
              stroke-width="9"
              stroke-linecap="round"
              [style.stroke]="arc.color"
              [attr.stroke-dasharray]="arc.dash"
              [attr.stroke-dashoffset]="arc.offset"
            />
          }
        </svg>
        <span class="absolute inset-0 flex flex-col items-center justify-center px-5 text-center" aria-hidden="true">
          <b class="font-semibold tabular-nums text-fg" [class]="long() ? 'text-sm' : 'text-3xl/8'">{{ total() }}</b>
          <span class="text-xs/4 text-fg-muted">{{ totalLabel() }}</span>
        </span>
      </span>
      <ul class="w-full min-w-0 flex-1 space-y-3.75" aria-label="Legenda">
        @for (row of rows(); track row.label) {
          <li data-legend-row class="flex min-w-0 items-center gap-2.5 text-base/5">
            <i class="size-3 shrink-0 rounded-full" aria-hidden="true" [style.background-color]="row.color"></i>
            <span data-legend-label class="min-w-0 flex-1 break-words text-fg-body">{{ row.label }}</span>
            @if (long()) {
              <span class="shrink-0 text-sm tabular-nums text-fg-muted">{{ row.pct }}%</span>
            }
            <span class="shrink-0 tabular-nums text-fg">{{ row.text }}</span>
          </li>
        } @empty {
          <li class="text-sm text-fg-muted">{{ emptyText() }}</li>
        }
      </ul>
    </div>
  `,
})
export class SliceRing {
  readonly emptyText = input('Sem dados no período.');
  readonly rows = input.required<readonly SliceRow[]>();
  readonly total = input.required<string>();
  readonly totalLabel = input('total');
  readonly summary = input.required<string>();

  /** The total is money (or another long text), not a count. */
  protected readonly long = computed(() => this.total().length > 5);
  protected readonly arcs = computed(() => arcsOf(this.rows()));
}

/** New look of the `bar` layout: one row of round pieces, then name, percent and value. */
@Component({
  selector: 'app-slice-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <div data-split-bar role="img" class="flex gap-[3px] rounded-full empty:bg-surface-strong" [class]="plain() ? 'h-3 overflow-hidden' : 'h-4'" [attr.aria-label]="summary()">
      @for (row of rows(); track row.label) {
        @if (row.value > 0) {
          <i class="min-w-1.5 basis-0" [class.rounded-full]="!plain()" [style.flex-grow]="row.value" [style.background-color]="row.color"></i>
        }
      }
    </div>
    <ul class="mt-5 space-y-3.5" aria-label="Legenda">
      @for (row of rows(); track row.label) {
        <li data-legend-row class="flex min-w-0 items-center gap-3 text-base/6">
          <i class="size-3 shrink-0" [class]="plain() ? 'rounded-[3px]' : 'rounded-full'" aria-hidden="true" [style.background-color]="row.color"></i>
          <span data-legend-label class="min-w-0 flex-1 break-words text-fg-body">{{ row.label }}</span>
          @if (!plain()) {
            <span class="shrink-0 text-sm tabular-nums text-fg-muted">{{ row.pct }}%</span>
          }
          <span class="shrink-0 tabular-nums text-fg">{{ row.text }}</span>
        </li>
      } @empty {
        <li class="text-sm text-fg-muted">{{ emptyText() }}</li>
      }
    </ul>
  `,
})
export class SliceBar {
  /** Square marks and no percent; the bar is one pill cut in pieces. */
  readonly plain = input(false);
  readonly emptyText = input('Sem dados no período.');
  readonly rows = input.required<readonly SliceRow[]>();
  readonly summary = input.required<string>();
}
