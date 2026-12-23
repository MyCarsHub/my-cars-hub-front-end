import { DOCUMENT } from '@angular/common';
import {
  DestroyRef,
  ElementRef,
  Signal,
  afterRenderEffect,
  inject,
  signal,
  untracked,
} from '@angular/core';

/** What a `fit` list shows: every column, the table without its `optional` columns, or the cards. */
export type DataListFit = 'table' | 'compact' | 'cards';

/** Sub-pixel slack: widths come from layout as fractions. */
const FIT_SLACK = 1;

/**
 * The fit rule (pure; px). `fullMin` is the narrowest the whole table can lay out, `optionalMin`
 * the share of it the `optional` columns take (0 = none). The whole table while it fits the room;
 * else the table without the optional columns, if that fits; else the cards. Never a scroll.
 */
export function fitLayout(room: number, fullMin: number, optionalMin: number): DataListFit {
  if (fullMin <= room + FIT_SLACK) return 'table';
  if (optionalMin > 0 && fullMin - optionalMin <= room + FIT_SLACK) return 'compact';
  return 'cards';
}

/** "A", "A e B", "A, B e C" (the line that names the columns the table left out). */
export function joinPt(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

export interface DataListFitSource {
  /** The box around the table. */
  readonly wrap: Signal<ElementRef<HTMLElement> | undefined>;
  readonly enabled: Signal<boolean>;
  /** Anything that changes the rows or the columns: measured again after it renders. */
  readonly content: Signal<unknown>;
}

/** Keeps the measured layout of a `fit` list. Create it in a component's injection context. */
export class DataListFitMeter {
  /** 'table' until measured (and always where there is no layout). */
  readonly mode = signal<DataListFit>('table');
  /** Width the optional columns took the last time they were drawn (dropped ones measure 0). */
  private optionalMin = 0;

  constructor(private readonly source: DataListFitSource) {
    const win = inject(DOCUMENT).defaultView;
    let observer: ResizeObserver | null = null;
    let watched: Element | null = null;
    let frame = 0;
    const schedule = (): void => {
      if (!win || frame) return;
      frame = win.requestAnimationFrame(() => {
        frame = 0;
        this.measure();
      });
    };
    // Measure again when the list's width changes (window, sidebar), when the table's own size
    // does (rows, loading over), and after every render that changes the rows or the columns.
    afterRenderEffect(() => {
      if (!source.enabled()) return;
      source.content();
      const wrap = source.wrap()?.nativeElement ?? null;
      untracked(() => {
        if (!wrap || !win || typeof win.ResizeObserver !== 'function') return;
        const table = wrap.querySelector('table');
        if (wrap !== watched) {
          const ro = (observer ??= new win.ResizeObserver(schedule));
          ro.disconnect();
          ro.observe(wrap);
          if (table) ro.observe(table);
          watched = wrap;
        }
        schedule();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      if (frame) win?.cancelAnimationFrame(frame);
    });
  }

  /**
   * How narrow the table can get (a table never lays out narrower than its content, so at width 0
   * it shows its minimum) against the room inside its wrap; then the layout that fits.
   */
  private measure(): void {
    const wrap = this.source.wrap()?.nativeElement;
    const table = wrap?.querySelector('table');
    const w = wrap?.ownerDocument.defaultView;
    if (!wrap || !table || !w) return;
    const style = w.getComputedStyle(wrap);
    // Below cardsBelow the wrap is display:none and the cards already show.
    if (style.display === 'none') return;
    const room =
      wrap.getBoundingClientRect().width -
      (parseFloat(style.paddingLeft) || 0) -
      (parseFloat(style.paddingRight) || 0);
    if (!(room > 0)) return;
    const compact = this.mode() === 'compact';
    const before = table.style.width;
    table.style.width = '0px';
    const min = table.getBoundingClientRect().width;
    if (!compact) {
      let optional = 0;
      table.querySelectorAll('th[data-optional]').forEach((th) => {
        optional += th.getBoundingClientRect().width;
      });
      this.optionalMin = optional;
    }
    table.style.width = before;
    const fullMin = compact ? min + this.optionalMin : min;
    this.mode.set(fitLayout(room, fullMin, this.optionalMin));
  }
}
