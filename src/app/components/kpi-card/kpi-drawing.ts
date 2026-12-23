import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** x of y, both real numbers the page already has. Without them the card draws nothing. */
export interface KpiParts {
  readonly done: number;
  readonly of: number;
}

/** `auto`: few whole items become blocks, everything else a ring. */
export type KpiDrawing = 'auto' | 'ring' | 'blocks' | 'bar';

/** Above this the blocks are slivers on a phone card, so the same data becomes a ring. */
export const MAX_BLOCKS = 16;

/** Pure: the drawing for `parts`, or `null` when there is nothing real to draw. */
export function drawingOf(
  parts: KpiParts | null,
  kind: KpiDrawing,
): Exclude<KpiDrawing, 'auto'> | null {
  if (!parts || !Number.isFinite(parts.done) || !(parts.of > 0) || !Number.isFinite(parts.of))
    return null;
  const countable =
    Number.isInteger(parts.done) && Number.isInteger(parts.of) && parts.of <= MAX_BLOCKS;
  if (kind === 'auto') return countable && parts.of > 1 ? 'blocks' : 'ring';
  return kind === 'blocks' && !countable ? 'ring' : kind;
}

/** Pure: 0..1, never outside. */
export const shareOf = (parts: KpiParts): number => Math.max(0, Math.min(1, parts.done / parts.of));

/**
 * Ring of a KPI card, in the colour of the text around it (`currentColor`), so one drawing serves
 * the orange, blue, white and dark cards. "100%" is only written when it is complete.
 */
@Component({
  selector: 'app-kpi-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative grid size-11 shrink-0 place-items-center', 'data-kpi-ring': '' },
  template: `
    <svg
      viewBox="0 0 44 44"
      class="absolute inset-0 size-full -rotate-90"
      fill="none"
      stroke="currentColor"
      stroke-width="4"
      aria-hidden="true"
    >
      <circle cx="22" cy="22" r="20" class="opacity-20" />
      @if (share() > 0) {
        <circle
          cx="22"
          cy="22"
          r="20"
          pathLength="100"
          stroke-linecap="round"
          [attr.stroke-dasharray]="share() * 100 + ' 100'"
        />
      }
    </svg>
    <span class="text-xs font-semibold tabular-nums tracking-tight" [class]="ink()"
      >{{ percent() }}%</span
    >
  `,
})
export class KpiRing {
  readonly parts = input.required<KpiParts>();
  /** Colour of the text inside, when the arc has a colour of its own. */
  readonly ink = input('');

  protected readonly share = computed(() => shareOf(this.parts()));
  protected readonly percent = computed(() => {
    const s = this.share();
    if (s === 0 || s === 1) return s * 100;
    return Math.max(1, Math.min(99, Math.round(s * 100)));
  });
}

/**
 * One block per item, the first `done` filled in the colour of the text around it; the others take
 * `empty`, a solid tone of the card, so what is missing never reads as a faded part of what is there.
 */
@Component({
  selector: 'app-kpi-blocks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mt-2 flex h-4 gap-[3px] lg:mt-3 lg:h-5.5', 'data-kpi-blocks': '' },
  template: `
    <span class="sr-only">{{ parts().done }} de {{ parts().of }}</span>
    @for (filled of blocks(); track $index) {
      <i
        aria-hidden="true"
        class="flex-1 rounded-sm"
        [class]="filled ? 'bg-current' : empty()"
        [attr.data-empty]="filled ? null : ''"
      ></i>
    }
  `,
})
export class KpiBlocks {
  readonly parts = input.required<KpiParts>();
  readonly empty = input('opacity-20 bg-current');
  protected readonly blocks = computed(() =>
    Array.from({ length: this.parts().of }, (_, i) => i < this.parts().done),
  );
}
