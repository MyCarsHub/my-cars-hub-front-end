import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { DateRange } from '../../../components/date-range-picker/date-range-picker';
import { KpiCard, KpiDelta } from '../../../components/kpi-card/kpi-card';
import { SummaryGrid } from '../../../components/core/summary-grid/summary-grid';
import { UiNext } from '../../../services/ui-next.service';
import { DashboardSummaryDto, formatBRLWhole } from '../../../types/dashboard.types';
import { MONTHS_SHORT, nextDelta } from '../dashboard-look';

/** Delta comparativo entre janela atual e imediatamente anterior. */
export interface DeltaInfo {
    /** "+12,3%" ou "-8,0%"; null quando não há base de comparação. */
    label: string | null;
    direction: 'up' | 'down' | 'flat';
}

/** The six numbers of the period. Amounts come ready from the back-end; here only their captions. */
@Component({
    selector: 'app-dashboard-kpis',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [KpiCard, SummaryGrid],
    host: { class: 'contents' },
    templateUrl: './dashboard-kpis.html',
})
export class DashboardKpis {
    /** The numbers of the chosen period; null while they are unknown. */
    readonly summary = input.required<DashboardSummaryDto | null>();
    /** The last good answer, of any period: Ocupação and Em atraso are about now. */
    readonly now = input.required<DashboardSummaryDto | null>();
    /** The period has no numbers yet and they are on the way. */
    readonly loading = input(false);
    readonly failed = input(false);
    readonly range = input<DateRange | null>(null);
    protected readonly next = inject(UiNext).on;
    protected readonly placeholder = computed(() => (this.next() || this.failed() ? 'dash' : 'none'));

    /** New look: the occupancy is also drawn, as the ring that takes the place of the icon. */
    protected readonly occupancyParts = computed(() => {
        const s = this.now();
        return this.next() && s ? { done: s.fleet.utilizationPct, of: 100 } : null;
    });

    protected readonly billingDelta = computed<DeltaInfo>(() => {
        const f = this.summary()?.finance;
        return this.formatDelta(f?.revenueCents ?? 0, f?.previousRevenueCents ?? 0);
    });

    protected readonly receivedDelta = computed<DeltaInfo>(() => {
        const f = this.summary()?.finance;
        return this.formatDelta(f?.receivedCents ?? 0, f?.previousReceivedCents ?? 0);
    });

    /** Delta as the KPI card wants it: a tinted chip (`↗ 8%`) plus a caption; `null` with no base to compare. */
    private kpiDelta(d: DeltaInfo, caption: string): KpiDelta | null {
        if (!d.label) return null;
        if (this.next()) return nextDelta(d.label, d.direction, caption);
        const arrow = d.direction === 'up' ? '↗ ' : d.direction === 'down' ? '↘ ' : '';
        const tone = d.direction === 'up' ? 'good' : d.direction === 'down' ? 'bad' : 'neutral';
        return { chip: `${arrow}${d.label.replace(/^[+-]/, '')}`, text: caption, tone };
    }

    /**
     * Caption of a delta. The backend compares with the period of the same length right before; when
     * the range is a whole calendar month that period is the previous month, so say so.
     */
    protected readonly comparisonCaption = computed(() => {
        const r = this.range();
        if (r && /^\d{4}-\d{2}-01$/.test(r.from)) {
            const [y, m] = r.from.split('-').map(Number);
            const last = new Date(y, m, 0).getDate();
            if (r.to === `${r.from.slice(0, 8)}${String(last).padStart(2, '0')}`) {
                return this.next() ? `contra ${MONTHS_SHORT[(m + 10) % 12]}.` : 'vs mês passado';
            }
        }
        return this.next() ? 'contra período anterior' : 'vs período anterior';
    });

    protected readonly billingKpiDelta = computed(() =>
        this.kpiDelta(this.billingDelta(), this.comparisonCaption()),
    );

    /**
     * Recebido is cash by payment day, Faturado is accrual by due date: cash over accrual can pass
     * 100%, so the card never prints a share of the billed amount (it once read 151%).
     */
    protected readonly receivedKpiDelta = computed(() =>
        this.kpiDelta(this.receivedDelta(), this.comparisonCaption()),
    );

    /**
     * Profit margin over what came IN (Recebido + vehicle sales: the same base Lucro is built from,
     * so it cannot pass 100% while expenses are >= 0; never over Faturado), as the chip of the
     * Lucro card. `null` when nothing came in: a margin over zero is not a number.
     */
    protected readonly marginKpiDelta = computed<KpiDelta | null>(() => {
        const f = this.summary()?.finance;
        if (!f || !Number.isFinite(f.resultCents)) return null;
        const base = f.receivedCents + (f.saleRevenueCents ?? 0);
        if (!(base > 0)) return null;
        const pct = Math.round((f.resultCents / base) * 100);
        const formula = 'recebido + vendas − despesas';
        if (!this.next()) return { chip: `margem ${pct}%`, text: formula, tone: pct < 0 ? 'bad' : 'neutral' };
        // A loss stands out by the chip with its minus and by the formula, not by a colour on the number.
        return pct < 0 ? { chip: `Margem −${-pct}%`, text: formula, tone: 'bad' } : { text: `Margem ${pct}%`, tone: 'neutral' };
    });

    /**
     * Despesas caption. With Gastos that have no vehicle in the window, says how much of the total
     * is "locadora toda" (FEAT-0424): it is already INSIDE the total and is never spread by car.
     * Zero or absent (company without Gastos, or an older back-end): the caption is what it was.
     */
    protected readonly expensesDetail = computed(() => {
        const f = this.summary()?.finance;
        if (!f) return null;
        const wide = f.companyWideExpensesCents ?? 0;
        if (wide > 0 && this.next()) return `Com ${formatBRLWhole(wide)} da locadora toda`;
        return wide > 0
            ? `tudo que saiu no período, com ${formatBRLWhole(wide)} da locadora toda`
            : 'tudo que saiu no período';
    });

    /** Lucro caption: the formula, always; the margin chip replaces it only when there is a margin. */
    protected readonly resultKpiDetail = computed(() => {
        const f = this.summary()?.finance;
        return f && !this.marginKpiDelta() ? 'recebido + vendas − despesas' : null;
    });

    /**
     * Em atraso caption: the overdue share of the period's Faturado (`4,3% do faturado`) from
     * `overdueRateBp`. Faturado counts rent and the deposit, and so does the overdue figure that
     * sits under the percent (`overdueInPeriodCents`). The amount on the card is the whole stock
     * overdue today, so when it is larger than the in-period part (an older period is also late)
     * the caption says the total includes earlier periods, instead of letting the percent
     * pass for amount / Faturado. With no rate (Faturado zero, or a backend that does not send
     * it) the old caption (how many charges are behind the amount) stands, never a percent. The same
     * while the period has no numbers: the amount is of now, the percent would be of another period.
     */
    protected readonly overdueDetailLabel = computed(() => {
        const f = this.now()?.finance;
        if (!f) return null;
        const bp = this.summary()?.finance?.overdueRateBp;
        if (typeof bp === 'number' && Number.isFinite(bp)) {
            const pct = (bp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
            const inPeriod = f.overdueInPeriodCents;
            const stockOutsidePeriod =
                typeof inPeriod === 'number' && f.overdueChargesCents > inPeriod;
            return stockOutsidePeriod
                ? `${pct}% do faturado · total com períodos anteriores`
                : `${pct}% do faturado`;
        }
        const n = this.now()?.alerts?.overdueCharges?.count ?? 0;
        return n > 0 ? `${n} ${n === 1 ? 'cobrança' : 'cobranças'}` : 'cobranças vencidas ou falhas';
    });

    /**
     * Compara valor atual com valor da janela anterior. Retorna delta em % com
     * 1 casa decimal, mais direção (up/down/flat) para colorir a seta.
     */
    protected formatDelta(current: number, previous: number): DeltaInfo {
        if (previous === 0 && current === 0) {
            return { label: null, direction: 'flat' };
        }
        if (previous === 0) {
            return { label: 'novo', direction: 'up' };
        }
        const pct = ((current - previous) / Math.abs(previous)) * 100;
        const rounded = Math.round(pct * 10) / 10;
        if (rounded === 0) return { label: '0%', direction: 'flat' };
        const sign = rounded > 0 ? '+' : '';
        const label = `${sign}${rounded.toString().replace('.', ',')}%`;
        return { label, direction: rounded > 0 ? 'up' : 'down' };
    }
}
