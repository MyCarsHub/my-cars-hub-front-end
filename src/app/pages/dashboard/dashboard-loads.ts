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
    readonly summary: Signal<DashboardSummaryDto | null>;
    readonly loading: Signal<boolean>;
    readonly error: Signal<string | null>;
    load(range: DateRange): void;
}

/** The numbers of the chosen period. Must be called from an injection context. */
export function injectPeriodSummary(): PeriodSummary {
    const service = inject(DashboardService);
    const run = latestOnly();
    const summary = signal<DashboardSummaryDto | null>(null);
    const loading = signal(false);
    const error = signal<string | null>(null);
    return {
        summary,
        loading,
        error,
        load(range) {
            loading.set(true);
            error.set(null);
            run(service.loadOverview(range.from, range.to), {
                next: (res) => {
                    summary.set(res);
                    loading.set(false);
                },
                error: (err) => {
                    const message = (err as HttpErrorResponse | null)?.error?.message;
                    error.set(message ?? 'Não foi possível carregar o dashboard. Tente novamente.');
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
    show(monthKey: string): void;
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
    return {
        events,
        pending: computed(() => answered() === null || answered() !== month()),
        show(monthKey) {
            if (month() === monthKey) return;
            month.set(monthKey);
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
                },
            });
        },
    };
}
