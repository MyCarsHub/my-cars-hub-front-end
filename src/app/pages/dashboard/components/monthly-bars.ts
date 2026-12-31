import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    ElementRef,
    afterNextRender,
    afterRenderEffect,
    computed,
    inject,
    input,
    output,
    signal,
    viewChild,
} from '@angular/core';

import { ChartTooltip } from '../../../components/charts/chart-tooltip/chart-tooltip';

export interface MonthlyBar {
    readonly month: string;
    /** "jan/26". */
    readonly label: string;
    readonly heightPct: number;
    readonly value: string;
    /** "R$ 12,4k": what fits over the bar on a phone. */
    readonly shortValue: string;
    readonly isCurrent: boolean;
}

/** Widths in px as drawn: a column, and each text on one line. */
interface Room {
    readonly column: number;
    readonly full: readonly number[];
    readonly short: readonly number[];
    readonly label: readonly number[];
}

/**
 * The bars of a monthly series. A value is over its bar only when it fits there whole, by the
 * measured widths: a cut "R$ 124…" reads as another number. Hover, touch or focus on a bar tells
 * its month and its whole value in the tooltip of the charts, over the bars so it covers no value;
 * the name of the button says the same.
 */
@Component({
    selector: 'app-monthly-bars',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ChartTooltip],
    host: { class: 'relative block w-full min-w-0' },
    template: `
        <div aria-hidden="true" class="pointer-events-none invisible absolute size-0 overflow-hidden">
            <div #sizer class="w-max whitespace-nowrap text-axis-sm tabular-nums">
                @for (bar of bars(); track bar.month) {
                    <div><span data-room="full">{{ bar.value }}</span></div>
                    <div><span data-room="short">{{ bar.shortValue }}</span></div>
                    <div class="sm:text-xs"><span data-room="label">{{ bar.label }}</span></div>
                }
            </div>
        </div>
        <div class="relative flex h-40 items-end gap-1 sm:gap-2" role="group" aria-label="Valor de cada mês">
            @for (bar of bars(); track bar.month; let i = $index) {
                <button
                    type="button"
                    class="flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                    [attr.aria-label]="bar.label + ': ' + bar.value"
                    (click)="pick(bar)"
                    (focus)="active.set(bar.month)"
                    (blur)="active.set(null)"
                    (mouseenter)="active.set(bar.month)"
                    (mouseleave)="active.set(null)"
                    (keydown.escape)="active.set(null)"
                >
                    <span data-bar-value class="mb-1 h-4 whitespace-nowrap text-axis-sm/4 text-fg-subtle tabular-nums">{{ texts()[i] }}</span>
                    <span
                        class="block min-h-0.5 w-full rounded-t-md transition-all duration-500"
                        [class]="bar.isCurrent ? 'bg-primary-500' : 'bg-primary-200 dark:bg-primary-500/25'"
                        [style.height.%]="bar.heightPct"
                    ></span>
                </button>
            }
            @if (tip(); as t) {
                <app-chart-tooltip [rows]="t.rows" [x]="t.x" />
            }
        </div>
        <div class="mt-2 flex gap-1 sm:gap-2" aria-hidden="true">
            @for (bar of bars(); track bar.month) {
                <span data-bar-month class="min-w-0 flex-1 text-center text-axis-sm whitespace-nowrap text-fg-muted sm:text-xs">{{ withYear() ? bar.label : bar.label.slice(0, 3) }}</span>
            }
        </div>
    `,
})
export class MonthlyBars {
    readonly bars = input.required<readonly MonthlyBar[]>();
    readonly barClick = output<string>();

    /** The month being read; null = none. */
    protected readonly active = signal<string | null>(null);

    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
    private readonly sizer = viewChild.required<ElementRef<HTMLElement>>('sizer');
    /** Another width of the card, or of the texts (the font arrived): measure again. */
    private readonly resized = signal(0);
    /** Null until drawn: with no measure, no value is written. */
    private readonly room = signal<Room | null>(null);

    /** The same writing on every bar when the whole values fit; else the short one where it fits. */
    protected readonly texts = computed<readonly string[]>(() => {
        const room = this.room();
        const bars = this.bars();
        if (!room) return bars.map(() => '');
        if (room.full.every((w) => w <= room.column)) return bars.map((b) => b.value);
        return bars.map((b, i) => (room.short[i] <= room.column ? b.shortValue : ''));
    });

    protected readonly withYear = computed(() => {
        const room = this.room();
        return !!room && room.label.every((w) => w <= room.column);
    });

    protected readonly tip = computed(() => {
        const bars = this.bars();
        const i = bars.findIndex((b) => b.month === this.active());
        if (i < 0) return null;
        const bar = bars[i];
        return {
            rows: [{ key: bar.month, label: bar.label, value: bar.value }],
            x: ((i + 0.5) / bars.length) * 100,
        };
    });

    constructor() {
        const destroyRef = inject(DestroyRef);
        afterRenderEffect(() => {
            this.bars();
            this.resized();
            this.measure();
        });
        afterNextRender(() => {
            const view = this.host.nativeElement.ownerDocument.defaultView;
            if (typeof view?.ResizeObserver !== 'function') return;
            const observer = new view.ResizeObserver(() => this.resized.update((n) => n + 1));
            observer.observe(this.host.nativeElement);
            observer.observe(this.sizer().nativeElement);
            destroyRef.onDestroy(() => observer.disconnect());
        });
    }

    /** Safari does not focus a button that was touched, so the touch itself tells the value. */
    protected pick(bar: MonthlyBar): void {
        this.active.set(bar.month);
        this.barClick.emit(bar.month);
    }

    private measure(): void {
        const column = this.host.nativeElement.querySelector('button')?.getBoundingClientRect().width ?? 0;
        const widths = (kind: string) =>
            Array.from(
                this.sizer().nativeElement.querySelectorAll(`[data-room="${kind}"]`),
                (el) => el.getBoundingClientRect().width,
            );
        this.room.set(
            column > 0
                ? { column, full: widths('full'), short: widths('short'), label: widths('label') }
                : null,
        );
    }
}
