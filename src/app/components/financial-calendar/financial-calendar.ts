import { NgTemplateOutlet } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    OnInit,
    computed,
    inject,
    input,
    output,
    signal,
} from '@angular/core';

import { UiNext } from '../../services/ui-next.service';
import { CalendarNav } from '../calendar-nav/calendar-nav';
import { CalendarFace } from './calendar-face';

/** Whole reais (`R$ 48.200`), the tile format of the canvas; cents live in the day sheet. */
const WHOLE = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const wholeBRL = (cents: number): string => WHOLE.format(Math.round(cents / 100));
/** Placeholder of a tile without a value (the KPI cards' `placeholder="dash"`). */
const DASH = '—';

/**
 * What the grid needs from an event: the day, the direction (green or red dot) and the amount.
 * The rental dashboard's `CashflowEventDto` and the admin's platform cash both satisfy it.
 */
export interface CalendarEvent {
    /** ISO `yyyy-MM-dd`. */
    date: string;
    direction: 'IN' | 'OUT';
    amountCents: number;
}

/** Month totals given by the caller (the server's own sums) instead of summing the events. */
export interface CalendarTotals {
    inCents: number;
    outCents: number;
    balanceCents: number;
}

/** Tile captions; the rental dashboard keeps its defaults. */
export interface CalendarTileLabels {
    in: string;
    out: string;
    balance: string;
}

const RENTAL_LABELS: CalendarTileLabels = { in: 'Recebimentos', out: 'Pagamentos', balance: 'Saldo projetado' };

/**
 * `rental` (default): the rental company's dashboard, tiles under the grid, cells that fill the
 * card's height. `platform`: the admin's platform cash, tiles above the grid (then the projected
 * note), Saídas in plain text and taller desktop cells, as in the owner's admin canvas.
 */
export type CalendarVariant = 'rental' | 'platform';

/** Aggregated per-day view used to render each calendar cell. */
export interface DayCell {
    /** ISO `yyyy-MM-dd`. Empty string for pad cells. */
    date: string;
    dayOfMonth: number;
    inCents: number;
    outCents: number;
    inCount: number;
    outCount: number;
    isToday: boolean;
    isCurrentMonth: boolean;
    /** True on pad cells (previous/next month bleed). */
    isPad: boolean;
}

/**
 * Financial calendar — mobile-first month grid that plots cashflow events.
 *
 * A single {@link CalendarEvent} array is grouped by date; each cell shows
 * only the day number plus a green dot (IN) and/or a red dot (OUT); amounts live in the
 * month tiles and the day sheet. Cells stay a 7-col
 * grid at every viewport for visual continuity (users compare weekdays), but
 * shrink density on `< sm` while keeping a 44px minimum touch target.
 *
 * Selecting a day emits {@link daySelect} with the ISO date — the parent
 * renders the detail sheet.
 */
@Component({
    selector: 'app-financial-calendar',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [NgTemplateOutlet, CalendarFace, CalendarNav],
    templateUrl: './financial-calendar.html',
    styles: `
        @media (min-width: 1024px) {
            .fc-split {
                display: grid;
                grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
                gap: 1.5rem;
                align-items: start;
            }
            .fc-tall {
                min-height: 72px;
            }
        }
    `,
})
export class FinancialCalendar implements OnInit {
    /** All cashflow events for the current window (any subset of dates). */
    readonly events = input<readonly CalendarEvent[]>([]);

    /** Layout and colours of the tiles; see {@link CalendarVariant}. */
    readonly variant = input<CalendarVariant>('rental');

    /** Tile captions. */
    readonly labels = input<CalendarTileLabels>(RENTAL_LABELS);

    /** Month totals from the server; `null` sums the visible month's events (rental). */
    readonly totals = input<CalendarTotals | null>(null);

    /** The caller's totals are loading or failed: the tiles show a dash, never a made-up R$ 0. */
    readonly totalsPending = input(false);

    /** New look: under the title of a card the month's buttons go up beside it; in a sheet, `false`. */
    readonly inCard = input(true);

    /** Accessible name of a day cell; `null` keeps "Dia 3, 1 recebimento, 1 pagamento". */
    readonly describeDay = input<((date: string, dayOfMonth: number) => string) | null>(null);

    /** Currently-selected day (ISO). */
    readonly selectedDate = input<string | null>(null);

    /**
     * The business day (`YYYY-MM-DD`), from whoever has a clock of its own. Without it, the device's
     * day: a phone in another time zone would paint the wrong square and open the wrong month.
     */
    readonly today = input<string | null>(null);

    readonly daySelect = output<string>();

    /** Emitted with `YYYY-MM` on init and whenever the visible month changes. */
    readonly monthChange = output<string>();

    /** Internal month cursor as `YYYY-MM`. Defaults to current month. */
    private readonly monthCursor = signal<string>(this.buildTodayKey());

    ngOnInit(): void {
        this.monthCursor.set(this.buildTodayKey());
        this.monthChange.emit(this.monthCursor());
    }

    /** Single-letter header (the owner's design); `name` feeds the accessible label. */
    protected readonly weekdays = [
        { letter: 'D', name: 'Domingo' },
        { letter: 'S', name: 'Segunda-feira' },
        { letter: 'T', name: 'Terça-feira' },
        { letter: 'Q', name: 'Quarta-feira' },
        { letter: 'Q', name: 'Quinta-feira' },
        { letter: 'S', name: 'Sexta-feira' },
        { letter: 'S', name: 'Sábado' },
    ];

    protected readonly monthLabel = computed(() => {
        const [year, month] = this.monthCursor().split('-').map(Number);
        const d = new Date(year, month - 1, 1);
        // Only the first letter is upper-cased ("Novembro de 2026"); CSS `capitalize`
        // would also upper-case the preposition ("Novembro De 2026").
        const label = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        return label.charAt(0).toUpperCase() + label.slice(1);
    });

    /** Grouped events indexed by ISO date (yyyy-MM-dd). */
    private readonly eventsByDate = computed<Map<string, CalendarEvent[]>>(() => {
        const grouped = new Map<string, CalendarEvent[]>();
        for (const e of this.events()) {
            const bucket = grouped.get(e.date) ?? [];
            bucket.push(e);
            grouped.set(e.date, bucket);
        }
        return grouped;
    });

    protected readonly cells = computed<DayCell[]>(() => {
        const [year, month] = this.monthCursor().split('-').map(Number);
        const first = new Date(year, month - 1, 1);
        const daysInMonth = new Date(year, month, 0).getDate();
        const startPad = first.getDay(); // 0 = Sunday
        const todayIso = this.buildTodayIso();

        const cells: DayCell[] = [];

        // Leading pad (previous month tail) — kept blank & muted.
        for (let i = 0; i < startPad; i++) {
            cells.push(this.emptyCell());
        }

        for (let d = 1; d <= daysInMonth; d++) {
            const iso = `${year}-${this.pad(month)}-${this.pad(d)}`;
            const dayEvents = this.eventsByDate().get(iso) ?? [];
            let inCents = 0;
            let outCents = 0;
            let inCount = 0;
            let outCount = 0;
            for (const e of dayEvents) {
                if (e.direction === 'IN') {
                    inCents += e.amountCents;
                    inCount++;
                } else {
                    outCents += e.amountCents;
                    outCount++;
                }
            }
            cells.push({
                date: iso,
                dayOfMonth: d,
                inCents,
                outCents,
                inCount,
                outCount,
                isToday: iso === todayIso,
                isCurrentMonth: true,
                isPad: false,
            });
        }

        // Trailing pad — fill up to a multiple of 7.
        while (cells.length % 7 !== 0) {
            cells.push(this.emptyCell());
        }
        return cells;
    });

    /** Monthly summary — aggregates IN/OUT of the visible month only. */
    protected readonly monthSummary = computed(() => {
        const cells = this.cells();
        let inCents = 0;
        let outCents = 0;
        let inCount = 0;
        let outCount = 0;
        for (const c of cells) {
            if (!c.isCurrentMonth) continue;
            inCents += c.inCents;
            outCents += c.outCents;
            inCount += c.inCount;
            outCount += c.outCount;
        }
        return { inCents, outCents, inCount, outCount, balance: inCents - outCents };
    });

    protected readonly inLabel = computed(() =>
        this.totalsPending() ? DASH : wholeBRL(this.totals()?.inCents ?? this.monthSummary().inCents),
    );
    protected readonly outLabel = computed(() =>
        this.totalsPending() ? DASH : wholeBRL(this.totals()?.outCents ?? this.monthSummary().outCents),
    );
    protected readonly balanceLabel = computed(() =>
        this.totalsPending() ? DASH : wholeBRL(this.totals()?.balanceCents ?? this.monthSummary().balance),
    );

    protected readonly platform = computed(() => this.variant() === 'platform');
    private readonly next = inject(UiNext).on;
    /** New look, rental company only: the admin's platform cash keeps today's until its own wave. */
    protected readonly face = computed(() => this.next() && !this.platform());
    protected readonly describeCell = (cell: DayCell): string => this.cellLabel(cell);

    /*
     * Variant classes written out in full so Tailwind finds them in the source. Rental: the board
     * fills the card's height (cells stretch). Platform: fixed-height desktop cells beside the day
     * list, Entradas in green and Saídas in plain text (the admin canvas). The two platform-only
     * layout rules (`fc-split`, `fc-tall`) live in this component's styles, so they ship in its lazy
     * chunk instead of growing the global, initial stylesheet.
     */
    protected readonly split = computed(() => (this.platform() ? 'min-w-0 fc-split' : 'contents'));
    protected readonly mainCol = computed(() => (this.platform() ? 'min-w-0 flex flex-col' : 'contents'));
    protected readonly boardFill = computed(() => (this.platform() ? '' : 'lg:flex-1 lg:min-h-0'));
    protected readonly gridFill = computed(() => (this.platform() ? '' : 'lg:flex-1 lg:min-h-0 lg:auto-rows-fr'));
    protected readonly cellHeight = computed(() => (this.platform() ? 'fc-tall' : 'lg:min-h-[2.375rem]'));
    protected readonly inTone = computed(() =>
        this.platform()
            ? 'text-emerald-700 dark:text-emerald-300'
            : 'text-emerald-600 dark:text-emerald-300 lg:dark:text-emerald-400',
    );
    protected readonly outTone = computed(() =>
        this.platform() ? 'text-fg-body' : 'text-red-600 dark:text-red-300 lg:dark:text-rose-400',
    );

    protected prevMonth(): void {
        const [year, month] = this.monthCursor().split('-').map(Number);
        const d = new Date(year, month - 2, 1);
        this.setMonth(`${d.getFullYear()}-${this.pad(d.getMonth() + 1)}`);
    }

    protected nextMonth(): void {
        const [year, month] = this.monthCursor().split('-').map(Number);
        const d = new Date(year, month, 1);
        this.setMonth(`${d.getFullYear()}-${this.pad(d.getMonth() + 1)}`);
    }

    protected goToday(): void {
        this.setMonth(this.buildTodayKey());
    }

    private setMonth(key: string): void {
        if (this.monthCursor() === key) return;
        this.monthCursor.set(key);
        this.monthChange.emit(key);
    }

    protected onCellClick(cell: DayCell): void {
        if (cell.isPad) return;
        this.daySelect.emit(cell.date);
    }

    /** Accessible name of a day cell: the day plus what happens on it. */
    protected cellLabel(cell: DayCell): string {
        const describe = this.describeDay();
        if (describe) return describe(cell.date, cell.dayOfMonth);
        const parts = [`Dia ${cell.dayOfMonth}`];
        if (cell.inCount > 0) {
            parts.push(cell.inCount === 1 ? '1 recebimento' : `${cell.inCount} recebimentos`);
        }
        if (cell.outCount > 0) {
            parts.push(cell.outCount === 1 ? '1 pagamento' : `${cell.outCount} pagamentos`);
        }
        return parts.join(', ');
    }

    private emptyCell(): DayCell {
        return {
            date: '',
            dayOfMonth: 0,
            inCents: 0,
            outCents: 0,
            inCount: 0,
            outCount: 0,
            isToday: false,
            isCurrentMonth: false,
            isPad: true,
        };
    }

    private pad(n: number): string {
        return n < 10 ? `0${n}` : `${n}`;
    }

    private buildTodayKey(): string {
        return this.buildTodayIso().slice(0, 7);
    }

    private buildTodayIso(): string {
        const given = this.today();
        if (given) return given;
        const d = new Date();
        return `${d.getFullYear()}-${this.pad(d.getMonth() + 1)}-${this.pad(d.getDate())}`;
    }
}
