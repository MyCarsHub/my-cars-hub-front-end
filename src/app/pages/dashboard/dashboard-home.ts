import { Location, NgTemplateOutlet } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    Injector,
    afterNextRender,
    computed,
    effect,
    inject,
    signal,
    untracked,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { KpiCard } from '../../components/kpi-card/kpi-card';
import { ExpenseBreakdown } from '../../components/expense-breakdown/expense-breakdown';
import { FleetActivationService } from '../../services/fleet-activation.service';
import { SessionService } from '../../services/session.service';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { CardSkeleton } from './components/card-skeleton';
import { PageCard } from '../../components/core/page-card/page-card';
import { DashboardService } from '../../services/dashboard.service';
import {
    CashflowEventDto,
    DashboardSummaryDto,
    MonthlyResultDto,
    formatBRL,
    formatBRLWhole,
} from '../../types/dashboard.types';
import { DateRange, DateRangePicker, DateRangePresetKey } from '../../components/date-range-picker/date-range-picker';
import { MonthlyResultChart, shortBrl } from './components/monthly-result-chart';
import { FinancialCalendar } from '../../components/financial-calendar/financial-calendar';
import { CashflowDaySheet } from './components/cashflow-day-sheet';
import { CashAccumulationResponse } from '../../types/cash-accumulation.types';
import { cashAccumulationView, monthName } from '../../utils/cash-accumulation-view';
import { MONEY_AXIS_FLOOR_CENTS } from '../../utils/money-axis';
import { GrowthChart, GrowthSeries, GrowthXTick } from '../../components/charts/growth-chart/growth-chart';
import { RingLegendCard, RingSlice } from '../../components/charts/ring-legend-card/ring-legend-card';
import { RankingCard, RankingItem } from '../../components/charts/ranking-card/ranking-card';
import { DetailDialog } from '../../components/core/detail-dialog/detail-dialog';
import { injectAchievementsEnabled } from '../../services/achievements-gate';
import { AchievementsService } from '../../services/achievements.service';
import { DashboardAlerts } from './components/dashboard-alerts';
import { DashboardKpis } from './components/dashboard-kpis';
import { DashboardQuickActions } from './components/dashboard-quick-actions';
import { OffendersCard } from './components/offenders-card';
import { injectCarPhotos } from './dashboard-car-photos';
import { boardLook, moneyAxisMark, moneyAxisTop, nextCostColor, nextStatusColor, painted, shortMoney, withoutPlate } from './dashboard-look';
import { UiNext } from '../../services/ui-next.service';
import { DashboardAchievements } from '../../components/achievements/dashboard-achievements';
import {
    hasOpenChecklistMark,
    withoutOpenChecklistMark,
} from '../../components/achievements/checklist-sheet.store';
import type { VehicleStatus } from '../../types/vehicle.types';

interface StatusMeta {
    label: string;
    color: string;
}

const RENTAL_STATUS_META: Record<string, StatusMeta> = {
    RESERVED: { label: 'Reservados', color: '#3b82f6' },
    ACTIVE: { label: 'Ativos', color: '#0a9b62' },
    COMPLETED: { label: 'Concluídos', color: '#9aa3b2' },
    CANCELED: { label: 'Cancelados', color: '#fb7185' },
};

/**
 * Tipado pelo status: um status novo no back que faltasse aqui caía no cinza genérico com o
 * valor cru como rótulo. Sinistro usa o rosa do chip (o mesmo de "Cancelados" no anel de
 * aluguéis), distinto do laranja de "Alugados".
 */
const VEHICLE_STATUS_META: Record<VehicleStatus, StatusMeta> = {
    AVAILABLE: { label: 'Disponíveis', color: '#34d399' },
    RENTED: { label: 'Alugados', color: '#F63B04' },
    MAINTENANCE: { label: 'Manutenção', color: '#3b82f6' },
    SINISTRO: { label: 'Sinistro', color: '#fb7185' },
    INACTIVE: { label: 'Inativos', color: '#9aa3b2' },
};

const COST_CATEGORY_META: Record<string, StatusMeta> = {
    MAINTENANCE: { label: 'Manutenção', color: '#3b82f6' },
    FINES: { label: 'Multas', color: '#9aa3b2' },
    IPVA: { label: 'IPVA', color: '#ec4899' },
    INSURANCE: { label: 'Seguro', color: '#f59e0b' },
    FINANCING: { label: 'Financiamento', color: '#8b5cf6' },
    EXPENSES: { label: 'Gastos', color: '#14b8a6' },
};

const MONTH_LONG = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** `2026-06` -> `junho de 2026`. */
function monthLong(key: string): string {
    const [y, m] = key.split('-');
    return `${MONTH_LONG[Number(m) - 1] ?? m} de ${y}`;
}

/**
 * Dashboard MVP — foco em ações financeiras diárias.
 *
 * <h4>Blocos</h4>
 * Alerts, Fleet KPIs, Filtro/DateRange, Faturamento (4 cards + gráfico 6 meses),
 * Calendário Financeiro, Distribuições (aluguéis/veículos por status),
 * Top 5 por receita (veículos/motoristas), Top ofensores,
 * "Quanto já entrou no mês" (curva acumulada de caixa), Ações rápidas.
 */
@Component({
    selector: 'app-dashboard-home',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DefaultPageLayout,
        PageCard,
        DateRangePicker,
        MonthlyResultChart,
        FinancialCalendar,
        CashflowDaySheet,
        GrowthChart,
        RingLegendCard,
        RankingCard,
        DetailDialog,
        AlertBanner,
        RouterLink,
        KpiCard,
        ExpenseBreakdown,
        CardSkeleton,
        DashboardAchievements,
        DashboardAlerts,
        DashboardKpis,
        DashboardQuickActions,
        OffendersCard,
        NgTemplateOutlet,
    ],
    templateUrl: './dashboard-home.html',
})
export class DashboardHome {
    private readonly service = inject(DashboardService);
    private readonly activation = inject(FleetActivationService);

    private readonly session = inject(SessionService);
    protected readonly next = inject(UiNext).on;
    protected readonly board = computed(() => boardLook(this.next(), !!this.cashView() || this.cashPending()));
    protected readonly resultTitle = computed(() => (this.next() ? 'Recebido e lucro' : 'Recebido vs lucro'));
    protected readonly axisMark = moneyAxisMark;
    protected readonly cashAxisTop = computed(() => moneyAxisTop(Math.max(0, ...this.cashSeries().flatMap((s) => s.values.map((v) => v ?? 0))), MONEY_AXIS_FLOOR_CENTS));

    /**
     * FEAT-0080 — lembrete persistente pós-pulo: quem pulou o gate cai aqui e
     * precisa continuar vendo o convite enquanto a frota estiver vazia. Convite,
     * não alarme (variant info); some sozinho após o primeiro cadastro porque o
     * cache do FleetActivationService vira `true` no POST de criação. Erro na
     * consulta só omite o banner — nunca quebra o dashboard.
     *
     * MESMAS exclusões do `firstVehicleGuard`: DRIVER/VIEWER não podem receber
     * um convite para rota que o roleGuard de /veiculos bloqueia, e
     * PLATFORM_ADMIN opera acima do modelo de tenant. Fora do papel certo,
     * nem a consulta é feita — sem GET extra a cada dashboard.
     */
    protected readonly showActivationReminder = signal(false);

    /**
     * FEAT-0123 — curva acumulada do dinheiro RECEBIDO no mês.
     *
     * Carregada em paralelo com o resumo: é outro endpoint e outra pergunta
     * ("já se paga?" é do ROI; esta é "estou na frente do mês passado?").
     * Falha aqui não derruba o dashboard — o cartão simplesmente não aparece,
     * porque um cartão de dinheiro sem dado não tem o que dizer.
     */
    protected readonly cashAccumulation = signal<CashAccumulationResponse | null>(null);

    /** View of the cash curve: total, comparison sentence and both curves. */
    protected readonly cashView = computed(() => {
        const response = this.cashAccumulation();
        return response ? cashAccumulationView(response) : null;
    });

    protected readonly cashMonthLabel = computed(() => {
        const response = this.cashAccumulation();
        return response ? monthName(response.current.month) : '';
    });

    /** Money axis floor (R$ 100,00 in cents): an empty month gets a real 0..R$ 100 axis, not R$ 0,05. */
    protected readonly cashAxisFloor = MONEY_AXIS_FLOOR_CENTS;

    /**
     * Both curves live on the FULL month axis (the longer of the two months): this month is drawn
     * solid up to today, last month dashed to its last day, so the owner sees where last month
     * ended and not only how it started.
     */
    protected readonly cashLabels = computed(() => {
        const days = this.cashView()?.axisDays ?? 0;
        return Array.from({ length: days }, (_, i) => String(i + 1));
    });

    /** x marks "dia 1, 5, 10, ..." (only the first carries the word) (only the days that exist in the month axis). */
    protected readonly cashXTicks = computed<GrowthXTick[]>(() => {
        const days = this.cashView()?.axisDays ?? 0;
        return [1, 5, 10, 15, 20, 25, 30]
            .filter((d) => d <= days && !(this.next() && d === 1))
            .map((d) => ({ index: d - 1, text: d === 1 ? 'dia 1' : String(d) }));
    });

    /** Chip of the cash card: ahead of / behind last month ON THE SAME DAY; null without a base. */
    protected readonly cashLead = computed(() => {
        const r = this.cashAccumulation();
        if (!r || !(r.previousSameDayCents > 0)) return null;
        const pct = Math.round((r.deltaCents / r.previousSameDayCents) * 100);
        return { up: pct >= 0, text: `${this.next() ? '' : pct >= 0 ? '↗ ' : '↘ '}${Math.abs(pct)}% ${pct >= 0 ? 'à frente' : 'atrás'}` };
    });

    protected readonly cashSeries = computed<GrowthSeries[]>(() => {
        const view = this.cashView();
        if (!view) return [];
        return [
            {
                key: 'previous',
                label: 'Mês passado',
                color: '#a3a3a3',
                reference: true,
                values: view.previous.points.map((p) => p.cents),
            },
            {
                key: 'current',
                label: 'Este mês',
                color: '#F63B04',
                values: view.current.points.map((p) => p.cents),
            },
        ];
    });

    /**
     * OPERADOR da empresa: quem o `roleGuard` aceita nas rotas de frota
     * (`/alugueis`, `/veiculos`, `/manutencoes`, `/multas`, `/seguros`,
     * `/motoristas` — todas `roleGuard(['OWNER', 'MANAGER'])`).
     *
     * FEAT-0146 — vem do TOKEN, a MESMA fonte do guard. Antes vinha do espelho
     * `selectedRole` do `sessionStorage`, que é editável por DevTools e fica
     * com o papel da empresa ANTERIOR até a troca confirmar. Decidir poder por
     * uma fonte que o guard não consulta é como o menu oferecia o que o guard
     * recusava — e aqui o `roleGuard` REDIRECIONA para `/dashboard`, então o
     * motorista tocaria, a tela recarregaria nela mesma e nada explicaria.
     *
     * É o mesmo predicado para as três superfícies desta tela (ações rápidas,
     * chips de alerta e ROI): uma resposta só para "esta pessoa entra nas
     * rotas de frota?" em vez de três checagens que podem divergir.
     */
    protected readonly isOperator = computed(() => {
        const role = this.session.getCompanyRoleFromToken();
        return role === 'OWNER' || role === 'MANAGER';
    });

    private readonly location = inject(Location);
    /**
     * Chegou pelo "Ver os 4 passos" (cartão de próximo passo)? O bloco de selos abre a folha
     * uma vez quando monta. A marca sai do `history.state` logo no primeiro desenho, monte o
     * bloco ou não (GET falho, chave desligada): não reabre no Voltar nem na recarga.
     */
    private readonly arrivalState = this.location.getState();
    protected readonly openStepsOnArrival = signal(hasOpenChecklistMark(this.arrivalState));

    /** Dono (mesma fonte, o token): só ele vê o lembrete dos dados da empresa. */
    protected readonly isOwner = computed(() => this.session.getCompanyRoleFromToken() === 'OWNER');

    /**
     * Selos e "Comece por aqui" (canvas de 07/12), atrás da chave `COMPANY_ACHIEVEMENTS`.
     * Dono e gerente (o admin da plataforma entra pela própria empresa: a chave é por conta e
     * é ela que decide; a sessão de suporte fica de fora). Chave desligada: nada é injetado
     * nem buscado e a tela fica exatamente como antes (`injectAchievementsEnabled`). GET falho
     * também = como antes.
     */
    private readonly achievementsEnabled = injectAchievementsEnabled();
    private readonly achievementsOn = computed(
        () => this.isOperator() && this.achievementsEnabled(),
    );

    /** Só existe com a chave ligada: desligada, nem o serviço nem o GET entram na tela. */
    private readonly achievementsService = signal<AchievementsService | null>(null);
    private readonly injector = inject(Injector);

    protected readonly achievements = computed(() =>
        this.achievementsOn() ? (this.achievementsService()?.current() ?? null) : null,
    );

    /**
     * Checklist ainda aberto: o lembrete de frota vazia sai, porque o "Próximo passo" do cartão
     * do nível (com o botão "Cadastrar carro") já faz o mesmo convite.
     */
    protected readonly checklistShown = computed(() => {
        const a = this.achievements();
        return !!a && !a.checklist.completed;
    });

    /**
     * Com a chave ligada, o lembrete de frota vazia espera a resposta dos selos: senão ele
     * aparecia e logo sumia quando o checklist chegava (piscada). Falha libera o lembrete.
     */
    private readonly achievementsPending = computed(() => {
        if (!this.achievementsOn()) return false;
        const service = this.achievementsService();
        return !service || service.loading();
    });

    protected readonly showFleetReminder = computed(
        () =>
            this.showActivationReminder() && !this.achievementsPending() && !this.checklistShown(),
    );

    constructor() {
        const eligible = !this.session.isPlatformAdmin() && this.isOperator();

        const arrival = this.arrivalState;
        if (hasOpenChecklistMark(arrival)) {
            afterNextRender(() =>
                this.location.replaceState(this.location.path(), '', withoutOpenChecklistMark(arrival)),
            );
        }

        // A chave pode ligar depois (troca de empresa relê `features`): busca quando ligar.
        effect(() => {
            if (!this.achievementsOn()) return;
            untracked(() => {
                let service = this.achievementsService();
                if (!service) {
                    service = this.injector.get(AchievementsService);
                    this.achievementsService.set(service);
                }
                // Busca a cada abertura; se o menu acabou de pedir nesta navegação (ele
                // atualiza o "Passo X de 4"), usa a mesma resposta: um GET por navegação.
                service.refresh();
            });
        });

        /**
         * FEAT-0103 — o ROI por veiculo e OPERADOR: o backend responde 403 para
         * DRIVER (`RoleGuard.assertOperatorRole`, rota fora da allow-list do
         * `DriverReadScopePolicy`). Reuso a MESMA leitura de papel que o lembrete
         * de ativacao acima ja faz, em vez de inventar checagem nova: fora do
         * papel certo nem o GET sai, entao o motorista nao gera um 403 por
         * dashboard aberto.
         */
        this.service
            .loadCashAccumulation()
            .pipe(takeUntilDestroyed())
            .subscribe({
                next: (res) => {
                    this.cashAccumulation.set(res);
                    this.cashPending.set(false);
                },
                error: () => {
                    this.cashAccumulation.set(null);
                    this.cashPending.set(false);
                },
            });

        if (eligible) {
            this.activation
                .hasVehicles()
                .pipe(takeUntilDestroyed())
                .subscribe({
                    next: (has) => this.showActivationReminder.set(!has),
                    error: () => this.showActivationReminder.set(false),
                });
        }
    }

    /** Period pills of the prototype (no "Próximos" projections here). */
    protected readonly periodPresets: readonly DateRangePresetKey[] = [
        'today', '7d', 'monthCurrent', '30d', 'monthPast', 'year', 'custom',
    ];

    protected readonly summary = signal<DashboardSummaryDto | null>(null);
    private readonly carPhotos = injectCarPhotos(this.summary, this.isOperator);
    protected readonly loading = signal(false);
    protected readonly numbersFailed = computed(() => this.next() && !this.summary() && !!this.error());
    protected readonly error = signal<string | null>(null);

    /** No summary yet and no failure: every board card shows a placeholder in its own slot. */
    protected readonly pending = computed(() => !this.summary() && !this.error());

    /** The cash curve is its own request: its slot is held until it answers (or fails). */
    protected readonly cashPending = signal(true);

    /** Currently applied range — used on reload after failure. */
    protected readonly currentRange = signal<DateRange | null>(null);

    /** Currently selected day in the calendar — drives the detail sheet. */
    protected readonly selectedDay = signal<string | null>(null);

    // ---- Fleet ----------------------------------------------------------

    /*
     * NÃO existe legenda de capacidade no card de motoristas (FEAT-0070).
     *
     * Havia um `driverPlanLabel` com "X de Y do plano" / "motoristas ilimitados
     * no plano". O teto virou guarda-corpo interno, o backend removeu
     * `driverLimit` do `FleetDto` e a legenda saiu junto — o card mostra o
     * total e quantos estão ativos, que é operação, não capacidade. O card de
     * VEÍCULOS mantém a sua (`vehiclePlanLabel`): esse eixo continua comercial.
     */

    // ---- Faturamento — deltas vs período anterior + monthly ------------
    protected readonly billingLabel = computed(() =>
        formatBRL(this.summary()?.finance?.revenueCents ?? 0),
    );

    protected readonly receivedLabel = computed(() =>
        formatBRL(this.summary()?.finance?.receivedCents ?? 0),
    );

    protected readonly pendingChargesLabel = computed(() =>
        formatBRL(this.summary()?.finance?.pendingChargesCents ?? 0),
    );

    protected readonly overdueChargesLabel = computed(() =>
        formatBRL(this.summary()?.finance?.overdueChargesCents ?? 0),
    );

    /** "Olá, Lorran": first name from the session; plain "Olá" when the session has none. */
    protected readonly firstName = computed(
        () => this.session.getItem('name')?.trim().split(/\s+/)[0] || null,
    );
    protected readonly greeting = computed(() => {
        const first = this.firstName();
        return first ? `Olá, ${first}` : 'Olá';
    });

    // ---- Venda de veículos (FEAT-0074) -----------------------------------

    /**
     * Receita BRUTA de venda no período — categoria PONTUAL, própria.
     *
     * Decisão do usuário (FIX-0257): o card mostra a ENTRADA DE CAIXA do mês,
     * pelo valor bruto. Entra no lucro, mas fica fora do Recebido e do Faturado.
     */
    protected readonly saleRevenueCents = computed(
        () => this.summary()?.finance?.saleRevenueCents ?? 0,
    );

    /**
     * LIMITAÇÃO DE CONTRATO CONHECIDA: `saleRevenueCents` é uma SOMA e o
     * `FinanceDto` não traz nem `null` nem contagem de vendas. Logo uma venda
     * registrada por R$ 0 na janela é indistinguível de "não houve venda" e
     * fica invisível neste card. Não é defeito desta tela — o dado não existe;
     * a correção depende de o backend expor contagem (ou nulidade). Já
     * registrado como proposta de nó do backend.
     */
    protected readonly hasSaleRevenue = computed(() => this.saleRevenueCents() > 0);

    protected readonly saleRevenueLabel = computed(() => formatBRL(this.saleRevenueCents()));

    // ---- Cashflow (calendar) ---------------------------------------------
    // Kept separate from the filtered `summary` so the calendar always shows
    // every entry/exit for the visible month, regardless of the chart filters.
    protected readonly calendarCashflow = signal<CashflowEventDto[]>([]);
    /** New look: a month that failed to load shows a dash in the totals, never R$ 0. */
    protected readonly calendarFailed = signal(false);

    /** Month currently displayed by the calendar (`YYYY-MM`). */
    private readonly calendarMonth = signal<string | null>(null);

    protected readonly selectedDayEvents = computed<CashflowEventDto[]>(() => {
        const iso = this.selectedDay();
        if (!iso) return [];
        return this.calendarCashflow().filter((e) => e.date === iso);
    });

    // ---- Distributions --------------------------------------------------
    protected readonly rentalsByStatusSlices = computed<RingSlice[]>(() =>
        this.mapStatusSlices(this.summary()?.distributions?.rentalsByStatus ?? [], RENTAL_STATUS_META),
    );

    protected readonly vehiclesByStatusSlices = computed<RingSlice[]>(() =>
        this.mapStatusSlices(this.summary()?.distributions?.vehiclesByStatus ?? [], VEHICLE_STATUS_META),
    );

    // ---- Overview (FEAT-0467 / FEAT-0468) -------------------------------
    // Everything below is hidden when the backend does not send `overview`:
    // no zero is ever drawn in place of a number the screen does not have.
    protected readonly overview = computed(() => this.summary()?.overview ?? null);

    protected readonly monthlyResultMonths = computed<MonthlyResultDto[]>(
        () => this.overview()?.monthlyResult ?? [],
    );

    protected readonly hasResult = computed(() => this.monthlyResultMonths().length > 0);

    /** Month tapped on the bars; the sheet with its numbers opens on tap. */
    protected readonly resultMonth = signal<string | null>(null);
    protected readonly resultDetailOpen = signal(false);

    protected readonly resultDetail = computed(() => {
        const key = this.resultMonth();
        const m = this.monthlyResultMonths().find((r) => r.month === key);
        // `saleRevenueCents` is optional on the wire: a backend that does not send it reads as zero.
        return m ? { ...m, saleCents: m.saleRevenueCents ?? 0, title: monthLong(m.month) } : null;
    });

    protected onResultMonth(key: string): void {
        this.resultMonth.set(key);
        this.resultDetailOpen.set(true);
    }

    protected onResultDetailClosed(): void {
        this.resultDetailOpen.set(false);
    }

    /** Where each real received goes: what is left (profit) first, then each cost category. */
    protected readonly costSlices = computed<RingSlice[]>(() => {
        const costs = (this.overview()?.costByCategory ?? [])
            // Gastos is zero-filled by the back-end: hide it at 0 so a company without Gastos sees the same ring and legend as before.
            .filter((c) => c.category !== 'EXPENSES' || c.amountCents > 0)
            .map((c) => {
            const meta = COST_CATEGORY_META[c.category] ?? { label: c.category, color: '#9ca3af' };
            return painted({ label: meta.label, value: c.amountCents, color: meta.color }, this.next() ? nextCostColor(c.category) : null);
        });
        const profit = Math.max(0, this.summary()?.finance?.resultCents ?? 0);
        // Biggest first, like the canvas.
        if (this.next()) return [{ label: 'Lucro', value: profit, color: nextCostColor('PROFIT') }, ...costs].sort((a, b) => b.value - a.value);
        return [{ label: 'Lucro', value: profit, color: '#0a9b62' }, ...costs].sort((a, b) => b.value - a.value);
    });

    // ---- Top 5 by revenue -----------------------------------------------
    protected readonly topVehiclesByRevenue = computed<RankingItem[]>(() => {
        const rows = this.summary()?.finance?.byVehicle ?? [];
        // New look: the car without its plate, except when two cars would read the same.
        const names = rows.map((v) => withoutPlate(v.label));
        const namesOnce = new Set(names.filter((n) => names.indexOf(n) === names.lastIndexOf(n)));
        return rows.map((v) => ({
            id: v.id,
            name: this.next() && namesOnce.has(withoutPlate(v.label)) ? withoutPlate(v.label) : v.label,
            value: formatBRLWhole(v.revenueCents),
            short: this.next() ? shortMoney(v.revenueCents) : shortBrl(v.revenueCents),
            amount: v.revenueCents,
            picture: this.carPhotos().get(v.id) ?? { model: withoutPlate(v.label) },
        }));
    });

    protected readonly topDriversByRevenue = computed<RankingItem[]>(() =>
        (this.summary()?.finance?.byDriver ?? []).map((d) => ({
            id: d.id,
            name: d.label,
            value: formatBRLWhole(d.revenueCents),
            short: shortBrl(d.revenueCents),
            amount: d.revenueCents,
        })),
    );

    // The picker fires (rangeChange) on init with the 30d default,
    // which calls onRangeChange → reload(). No manual ngOnInit needed.

    protected onRangeChange(range: DateRange): void {
        this.currentRange.set(range);
        this.load(range);
    }

    protected reload(): void {
        const r = this.currentRange();
        if (r) this.load(r);
    }

    protected onDaySelect(iso: string): void {
        this.selectedDay.set(iso);
    }

    protected onDaySheetClose(): void {
        this.selectedDay.set(null);
    }

    protected onCalendarMonthChange(monthKey: string): void {
        if (this.calendarMonth() === monthKey) return;
        this.calendarMonth.set(monthKey);
        this.loadCalendarMonth(monthKey);
    }

    private loadCalendarMonth(monthKey: string): void {
        const [year, month] = monthKey.split('-').map(Number);
        const from = `${monthKey}-01`;
        const lastDay = new Date(year, month, 0).getDate();
        const to = `${monthKey}-${lastDay < 10 ? '0' : ''}${lastDay}`;
        this.service.loadOverview(from, to).subscribe({
            next: (res) => {
                this.calendarCashflow.set(res.finance?.cashflow ?? []);
                this.calendarFailed.set(false);
            },
            error: () => {
                this.calendarCashflow.set([]);
                this.calendarFailed.set(true);
            },
        });
    }

    // ---- Internals ------------------------------------------------------

    private mapStatusSlices(
        raw: { status: string; count: number }[],
        meta: Record<string, StatusMeta>,
    ): RingSlice[] {
        return raw.map((r) => {
            const m = meta[r.status] ?? { label: r.status, color: '#9ca3af' };
            return painted({ label: m.label, value: r.count, color: m.color }, this.next() ? nextStatusColor(r.status) : null);
        });
    }

    private load(range: DateRange): void {
        this.loading.set(true);
        this.error.set(null);
        this.service.loadOverview(range.from, range.to).subscribe({
            next: (res) => {
                this.summary.set(res);
                this.loading.set(false);
            },
            error: (err: HttpErrorResponse) => {
                const message =
                    err?.error?.message ??
                    'Não foi possível carregar o dashboard. Tente novamente.';
                this.error.set(message);
                this.loading.set(false);
            },
        });
    }
}
