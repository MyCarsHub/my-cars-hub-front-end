import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PageCard } from '../../../components/core/page-card/page-card';
import { PillTabOption, PillTabs } from '../../../components/core/pill-tabs/pill-tabs';
import { UiNext } from '../../../services/ui-next.service';
import { DashboardSummaryDto, formatBRLWhole } from '../../../types/dashboard.types';
import { OffenderRows } from './offender-rows';
import type { OffenderRow } from './top-offenders-table';

/** "Top ofensores": who had more fines in the period, by vehicle or by driver. */
@Component({
    selector: 'app-offenders-card',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [PageCard, PillTabs, OffenderRows],
    host: { class: 'contents' },
    template: `
        <app-page-card title="Top ofensores (multas)" [fill]="true" [reserveTitleLines]="!next()" data-offenders>
            <div class="next:max-sm:px-card px-4 pb-5 sm:px-6 min-w-0 flex-1 flex flex-col gap-3">
                @if (!next()) {
                    <p class="text-xs text-fg-muted">Quanto maior o selo, mais multas</p>
                } @else if (footer(); as sum) {
                    <p class="-mt-4 mb-1 text-sm/5 text-fg-muted" data-offender-summary>{{ sum }}</p>
                }
                <app-pill-tabs
                    [options]="modes"
                    [value]="mode()"
                    ariaLabel="Top ofensores por"
                    (selected)="mode.set($event)"
                />
                @if (loading()) {
                    <div class="h-14 rounded bg-placeholder-fill animate-pulse"></div>
                } @else if (rows().length === 0) {
                    <p class="text-sm text-fg-subtle py-4">{{ failed() ? 'Não foi possível carregar.' : 'Sem multas no período.' }}</p>
                } @else if (next()) {
                    <app-offender-rows [rows]="rows()" (pick)="open($event)" />
                } @else {
                    <ul class="flex flex-wrap gap-2 min-w-0" data-offender-chips>
                        @for (r of rows(); track r.id) {
                            <li class="min-w-0 max-w-full">
                                <button
                                    type="button"
                                    data-offender-chip
                                    class="inline-flex max-w-full min-w-0 items-center gap-1.5 h-11 rounded-xl bg-rose-500/10 px-3 text-sm text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                                    [attr.aria-label]="'Ver detalhes de ' + r.title"
                                    [title]="r.title"
                                    (click)="open(r)"
                                >
                                    <span class="min-w-0 truncate">{{ r.title }}</span>&ngsp;<b class="shrink-0 font-semibold">{{ r.count }}</b>
                                </button>
                            </li>
                        }
                    </ul>
                }
                @if (!next() && footer(); as sum) {
                    <p class="mt-auto text-xs text-fg-muted break-words" data-offender-summary>{{ sum }}</p>
                }
            </div>
        </app-page-card>
    `,
})
export class OffendersCard {
    readonly top = input.required<DashboardSummaryDto['topOffenders'] | null>();
    readonly loading = input(false);
    readonly failed = input(false);

    private readonly router = inject(Router);
    protected readonly next = inject(UiNext).on;
    protected readonly mode = signal<'vehicles' | 'drivers'>('vehicles');
    protected readonly modes: PillTabOption<'vehicles' | 'drivers'>[] = [
        { value: 'vehicles', label: 'Veículos' },
        { value: 'drivers', label: 'Motoristas' },
    ];

    protected readonly rows = computed<OffenderRow[]>(() => {
        const top = this.top();
        if (!top) return [];
        if (this.mode() === 'vehicles') {
            // The canvas names the car (`Onix 3`); two cars of one model would be indistinguishable,
            // so the plate is added only for the models that repeat.
            const modelCount = new Map<string, number>();
            for (const v of top.vehicles) modelCount.set(v.model, (modelCount.get(v.model) ?? 0) + 1);
            return top.vehicles.map((v) => ({
                id: v.vehicleId,
                title: v.model && (modelCount.get(v.model) ?? 0) === 1 ? v.model : `${v.model ?? ''} ${v.plate}`.trim(),
                subtitle: `${v.brand} ${v.model}`,
                count: v.count,
                totalAmountCents: v.totalAmountCents,
            }));
        }
        return top.drivers.map((d) => ({
            id: d.driverId,
            title: d.name,
            subtitle: `${d.count} multa(s)`,
            count: d.count,
            totalAmountCents: d.totalAmountCents,
        }));
    });

    /**
     * Sum of the LISTED rows: the server sends only the first five and no total of the period. The
     * new look says so (`9 multas, R$ 2.018 nos 5 veículos da lista`); today's text is kept with the
     * key off. Null with no fines.
     */
    protected readonly footer = computed(() => {
        const rows = this.rows();
        const n = rows.reduce((t, r) => t + r.count, 0);
        if (n === 0) return null;
        const cents = rows.reduce((t, r) => t + r.totalAmountCents, 0);
        const fines = `${n} ${n === 1 ? 'multa' : 'multas'}`;
        if (!this.next()) return `${fines} · ${formatBRLWhole(cents)} no período`;
        const who = this.mode() === 'vehicles' ? 'veículo' : 'motorista';
        const listed = rows.length === 1 ? `no ${who}` : `nos ${rows.length} ${who}s`;
        return `${fines}, ${formatBRLWhole(cents)} ${listed} da lista`;
    });

    protected open(row: OffenderRow): void {
        const base = this.mode() === 'vehicles' ? '/veiculos' : '/motoristas';
        this.router.navigateByUrl(`${base}/${row.id}`);
    }
}
