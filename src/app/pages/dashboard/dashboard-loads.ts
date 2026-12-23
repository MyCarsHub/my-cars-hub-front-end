import { DestroyRef, Signal, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription } from 'rxjs';
import type { DateRange } from '../../components/date-range-picker/date-range-picker';
import { DashboardService } from '../../services/dashboard.service';
import type { CashflowEventDto, DashboardSummaryDto } from '../../types/dashboard.types';

/** Runs one request at a time: asking again cancels the one before, so a late answer never lands. */
function latestOnly(): <T>(request: Observable<T>, on: { next: (res: T) => void; error: (err: unknown) => void }) => void {
    const life = inject(DestroyRef);
    let running: Subscription | undefined;
    return (request, on) => {
        running?.unsubscribe();
        running = request.pipe(takeUntilDestroyed(life)).subscribe(on);
    };
}

export interface PeriodSummary {
    /** The last answer, whatever period it is of. */
    readonly summary: Signal<DashboardSummaryDto | null>;
    /** The answer of the period asked for; null while it loads and when it failed. */
    readonly current: Signal<DashboardSummaryDto | null>;
    /** The last answer, kept while another period loads; null from a failure until the next answer. */
    readonly settled: Signal<DashboardSummaryDto | null>;
    readonly loading: Signal<boolean>;
    readonly error: Signal<string | null>;
    load(range: DateRange): void;
}

/** The numbers of the chosen period. Must be called from an injection context. */
export function injectPeriodSummary(): PeriodSummary {
    const service = inject(DashboardService);
    const run = latestOnly();
    const summary = signal<DashboardSummaryDto | null>(null);
    /** The period asked for, and the one `summary` belongs to. */
    const asked = signal<string | null>(null);
    const answered = signal<string | null>(null);
    const failedSince = signal(false);
    const loading = signal(false);
    const error = signal<string | null>(null);
    return {
        summary,
        current: computed(() => (answered() === asked() ? summary() : null)),
        settled: computed(() => (failedSince() ? null : summary())),
        loading,
        error,
        load(range) {
            const key = `${range.from}/${range.to}`;
            asked.set(key);
            loading.set(true);
            error.set(null);
            run(service.loadOverview(range.from, range.to), {
                next: (res) => {
                    summary.set(res);
                    answered.set(key);
                    failedSince.set(false);
                    loading.set(false);
                },
                error: (err) => {
                    const message = (err as HttpErrorResponse | null)?.error?.message;
                    error.set(message ?? 'Não foi possível carregar o dashboard. Tente novamente.');
                    failedSince.set(true);
                    loading.set(false);
                },
            });
        },
    };
}

export interface CalendarMonth {
    readonly events: Signal<readonly CashflowEventDto[]>;
    /** The month on screen is loading or failed: its totals are unknown, never R$ 0. */
    readonly pending: Signal<boolean>;
    /** The month on screen failed and no new request for it is running. */
    readonly failed: Signal<boolean>;
    show(monthKey: string): void;
    /** Asks again for the month on screen, only when it failed. */
    retry(): void;
}

/**
 * Entries and exits of the month the calendar shows, apart from the period of the page.
 * Must be called from an injection context.
 */
export function injectCalendarMonth(): CalendarMonth {
    const service = inject(DashboardService);
    const run = latestOnly();
    const events = signal<readonly CashflowEventDto[]>([]);
    /** The month `events` belong to; anything else on screen has no answer yet. */
    const answered = signal<string | null>(null);
    const month = signal<string | null>(null);
    const failed = signal(false);
    const load = (monthKey: string): void => {
        failed.set(false);
        const [year, number] = monthKey.split('-').map(Number);
        const lastDay = String(new Date(year, number, 0).getDate()).padStart(2, '0');
        run(service.loadOverview(`${monthKey}-01`, `${monthKey}-${lastDay}`), {
            next: (res) => {
                events.set(res.finance?.cashflow ?? []);
                answered.set(monthKey);
            },
            error: () => {
                events.set([]);
                answered.set(null);
                failed.set(true);
            },
        });
    };
    return {
        events,
        pending: computed(() => answered() === null || answered() !== month()),
        failed,
        show(monthKey) {
            if (month() === monthKey) return;
            month.set(monthKey);
            load(monthKey);
        },
        retry() {
            const key = month();
            if (key && failed()) load(key);
        },
    };
}
