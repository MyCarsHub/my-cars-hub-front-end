import { HttpContext } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { PageCard } from '../../../components/core/page-card/page-card';
import { PaintedCard, PaintedTone } from '../../../components/core/painted-card/painted-card';
import { PillTabOption, PillTabs } from '../../../components/core/pill-tabs/pill-tabs';
import { UnitBlocks } from '../../../components/core/unit-blocks/unit-blocks';
import { ExpenseBreakdown } from '../../../components/expense-breakdown/expense-breakdown';
import { RankingRows, RankingLine } from '../../../components/charts/ranking-card/ranking-rows';
import {
  VehicleThumb,
  VehicleThumbSource,
} from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { BrlPipe, formatBrl } from '../../../pipes/brl.pipe';
import { OWNED_HTTP_ERRORS } from '../../../services/http-errors.context';
import { ReportsService } from '../../../services/reports.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { DriverProblematicRow, REPORT_LABELS, ReportsOverviewResponse } from '../../../types/reports.types';
import { MonthlyPointDto } from '../../../types/dashboard.types';
import { formatPersonName, formatPlate } from '../../../utils/display-format';
import { MonthlyBillingChart } from '../../dashboard/components/monthly-billing-chart';
import { PHOTOS_PER_REQUEST } from '../../dashboard/dashboard-car-photos';

type CarTab = 'profit' | 'loss' | 'return';
type DriverTab = 'paid' | 'owes';

interface Card {
  readonly tone: PaintedTone;
  readonly label: string;
  readonly cents: number;
  readonly hint: string;
}

interface CarRow {
  readonly id: string;
  readonly name: string;
  readonly sub: string;
  readonly value: number;
  readonly picture: VehicleThumbSource;
  /** Larguras em %, na mesma escala entre os carros: o que entrou e o que saiu. */
  readonly earned: number;
  readonly spent: number;
}

interface Segment {
  readonly label: string;
  readonly count: number;
  readonly share: number;
  readonly fill: string;
}

const CAR_TABS: readonly PillTabOption<CarTab>[] = [
  { value: 'profit', label: 'Lucro' },
  { value: 'loss', label: 'Prejuízo' },
  { value: 'return', label: 'Retorno' },
];
const DRIVER_TABS: readonly PillTabOption<DriverTab>[] = [
  { value: 'paid', label: 'Quem pagou' },
  { value: 'owes', label: 'Quem deve' },
];

/**
 * Relatórios no visual novo (canvas "Relatorios"): os 4 cartões pintados, a receita por mês,
 * para onde foi o dinheiro, os carros, os motoristas, ocupação, aluguéis e por onde entrou. Só
 * desenha o que a API já responde: período, exportação e erros continuam na página.
 */
@Component({
  selector: 'app-reports-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AlertBanner, BrlPipe, ExpenseBreakdown, MonthlyBillingChart, PageCard, PaintedCard, PillTabs,
    RankingRows, UnitBlocks, VehicleThumb,
  ],
  host: { class: 'block min-w-0 space-y-stack' },
  template: `
    @let r = report();
    @if (empty()) {
      <section class="rounded-card bg-surface p-card sm:p-6" role="status">
        <h2 class="text-lg font-medium text-fg">Sem cobranças quitadas no período</h2>
        <p class="mt-1 text-sm text-fg-muted">As cobranças pendentes aparecem em {{ labels.receivable }} quando existirem.</p>
      </section>
    } @else {
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4" data-report-cards>
        @for (card of cards(); track card.label) {
          <app-painted-card [tone]="card.tone">
            <span class="text-sm">{{ card.label }}</span>
            <span class="whitespace-nowrap text-xl font-medium tabular-nums sm:text-figure-sm">{{ card.cents | brl }}</span>
            <span class="text-xs">{{ card.hint }}</span>
          </app-painted-card>
        }
      </div>
    }

    <div class="grid min-w-0 grid-cols-1 gap-stack xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      @if (r.financial.monthlyRevenue.length > 0) {
        <app-page-card title="Recebido por mês">
          <div class="min-w-0 p-card">
            <app-monthly-billing-chart [data]="monthly()" />
            @if (partial()) {
              <p class="mt-3 text-xs text-fg-subtle">Alguns meses são parciais: o período não cobre o mês inteiro.</p>
            }
          </div>
        </app-page-card>
      }
      @if (r.financial.expenseBreakdown; as breakdown) {
        <app-page-card title="Para onde foi o dinheiro">
          <div class="min-w-0 p-card" data-operating-cost-breakdown>
            <p class="text-figure font-medium tabular-nums text-fg">{{ r.financial.operatingCostCents | brl }}</p>
            <p class="mb-4 text-sm text-fg-muted">de custos no período</p>
            <app-expense-breakdown [breakdown]="breakdown" ariaLabel="Custo operacional por categoria" />
            @if ((r.financial.companyWideExpensesCents ?? 0) > 0) {
              <p class="mt-3 text-xs text-fg-subtle" data-company-wide-expenses>
                Locadora toda: {{ r.financial.companyWideExpensesCents! | brl }} em Gastos sem veículo, já dentro dos custos.
              </p>
            }
          </div>
        </app-page-card>
      }
    </div>

    <div class="grid min-w-0 grid-cols-1 items-start gap-stack lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <app-page-card title="Carros">
        <div class="min-w-0 space-y-4 p-card">
          <app-pill-tabs [options]="carTabs" [value]="carTab()" ariaLabel="Ver carros por" (selected)="pickCarTab($event)" />
          @if (carTab() === 'return') {
            @if (reports.vehicleRoiError(); as message) {
              <app-alert-banner variant="error" [message]="message" />
            } @else if (reports.vehicleRoiLoading()) {
              <p class="text-sm text-fg-muted" role="status">Carregando retorno…</p>
            }
          }
          <p class="flex gap-4 text-xs text-fg-muted" aria-hidden="true">
            <span class="flex items-center gap-1.5"><i class="size-2 rounded-full bg-emerald-500"></i>{{ carTab() === 'return' ? 'Voltou' : 'Rendeu' }}</span>
            <span class="flex items-center gap-1.5"><i class="size-2 rounded-full bg-primary-500"></i>Custou</span>
          </p>
          <ol class="space-y-4" data-car-rows>
            @for (car of carRows(); track car.id) {
              <li class="flex min-w-0 items-center gap-3">
                <app-vehicle-thumb class="shrink-0" [vehicle]="car.picture" />
                <div class="min-w-0 flex-1">
                  <p class="flex justify-between gap-2 text-base text-fg">
                    <span class="min-w-0 truncate">{{ car.name }}</span>
                    <span class="shrink-0 tabular-nums">{{ car.value | brl }}</span>
                  </p>
                  <p class="truncate text-xs text-fg-muted">{{ car.sub }}</p>
                  <span class="mt-1.5 flex flex-col gap-0.5" aria-hidden="true">
                    <i class="block h-1 rounded-full bg-emerald-500" [style.width.%]="car.earned"></i>
                    <i class="block h-1 rounded-full bg-primary-500" [style.width.%]="car.spent"></i>
                  </span>
                </div>
              </li>
            } @empty {
              <li class="py-4 text-center text-sm text-fg-subtle">{{ carEmpty() }}</li>
            }
          </ol>
        </div>
      </app-page-card>

      <div class="min-w-0 space-y-stack">
      <app-page-card title="Motoristas">
        <div class="min-w-0 space-y-4 p-card">
          <app-pill-tabs [options]="driverTabs" [value]="driverTab()" ariaLabel="Ver motoristas por" (selected)="driverTab.set($event)" />
          @if (driverTab() === 'paid') {
            @if (paid().length > 0) {
              <app-ranking-rows [rows]="paid()" />
            } @else {
              <p class="py-4 text-center text-sm text-fg-subtle">Ninguém pagou no período.</p>
            }
          } @else {
            <ul class="space-y-3">
              @for (d of r.driverRanking.topProblematic; track d.driverId) {
                <li class="flex min-w-0 justify-between gap-3">
                  <span class="min-w-0">
                    <span class="block truncate text-base text-fg">{{ personName(d.name) }}</span>
                    <span class="block text-xs text-fg-muted">{{ owed(d) }}</span>
                  </span>
                  <span class="shrink-0 tabular-nums text-fg">{{ d.totalProblematicCents | brl }}</span>
                </li>
              } @empty {
                <li class="py-4 text-center text-sm text-fg-subtle">Nenhum motorista com pendências.</li>
              }
            </ul>
          }
        </div>
      </app-page-card>
      @if (r.losses && r.losses.totalCents > 0) {
        <app-page-card title="Perda" data-report-loss>
          <div class="space-y-3 p-card">
            <p class="text-figure font-medium tabular-nums text-fg">{{ r.losses.totalCents | brl }}</p>
            <p class="text-sm text-pretty text-fg-muted">não pagos no período. Não entra em Recebido nem em A receber.</p>
            <dl class="space-y-2 text-sm">
              @for (d of r.losses.drivers; track d.driverId) {
                <div class="flex justify-between gap-2">
                  <dt class="min-w-0 truncate text-fg-muted">{{ personName(d.name) }}</dt>
                  <dd class="shrink-0 tabular-nums text-fg">{{ d.lossCents | brl }}</dd>
                </div>
              }
            </dl>
          </div>
        </app-page-card>
      }
      </div>
    </div>

    <div class="grid min-w-0 grid-cols-1 items-start gap-stack md:grid-cols-3" id="operacao">
      <app-page-card title="Ocupação">
        <div class="space-y-3 p-card">
          <p class="text-figure font-medium tabular-nums text-fg">{{ occupancy() }}%</p>
          <app-unit-blocks class="h-6 text-brand-blue" [total]="10" [on]="occupancyBlocks()" />
          <p class="text-sm text-fg-muted">da frota alugada no período</p>
        </div>
      </app-page-card>
      <app-page-card title="Aluguéis">
        <div class="space-y-3 p-card">
          <p class="text-figure font-medium tabular-nums text-fg">{{ rentalsTotal() }}</p>
          <p class="text-sm text-fg-muted">no período</p>
          <span class="flex h-3 gap-1" aria-hidden="true">
            @for (s of rentals(); track s.label) {
              @if (s.count > 0) {
                <i class="block rounded-full" [class]="s.fill" [style.width.%]="s.share"></i>
              }
            }
          </span>
          <dl class="space-y-1.5 text-sm">
            @for (s of rentals(); track s.label) {
              <div class="flex items-center gap-2">
                <i class="size-2 shrink-0 rounded-full" [class]="s.fill" aria-hidden="true"></i>
                <dt class="flex-1 text-fg-muted">{{ s.label }}</dt>
                <dd class="tabular-nums text-fg">{{ s.count }}</dd>
              </div>
            }
          </dl>
        </div>
      </app-page-card>
      @if (r.financial.revenueByGateway.length > 0) {
        <app-page-card title="Por onde entrou">
          <div class="space-y-3 p-card">
            <p class="text-figure font-medium tabular-nums text-fg">{{ r.financial.grossRevenueCents | brl }}</p>
            <p class="text-sm text-fg-muted">recebido no período</p>
            <dl class="space-y-1.5 text-sm">
              @for (g of r.financial.revenueByGateway; track g.provider) {
                <div class="flex justify-between gap-2">
                  <dt class="min-w-0 truncate text-fg-muted">{{ g.provider }}</dt>
                  <dd class="shrink-0 tabular-nums text-fg">{{ g.amountCents | brl }}</dd>
                </div>
              }
            </dl>
          </div>
        </app-page-card>
      }
    </div>
  `,
})
export class ReportsBoard implements OnInit {
  protected readonly reports = inject(ReportsService);
  private readonly vehicles = inject(VehiclesService);
  private readonly destroyRef = inject(DestroyRef);

  readonly report = input.required<ReportsOverviewResponse>();
  /** Nada recebido, a receber nem gasto no período. */
  readonly empty = input(false);

  protected readonly labels = REPORT_LABELS;
  protected readonly carTabs = CAR_TABS;
  protected readonly driverTabs = DRIVER_TABS;
  protected readonly carTab = signal<CarTab>('profit');
  protected readonly driverTab = signal<DriverTab>('paid');
  protected readonly personName = formatPersonName;

  /** Fotos e nomes dos carros: enfeite, uma leitura por visita; se falhar fica a placa. */
  private readonly fleet = signal<ReadonlyMap<string, VehicleThumbSource>>(new Map());

  ngOnInit(): void {
    this.vehicles
      .list(
        { size: PHOTOS_PER_REQUEST, sort: 'plate_asc', includePhoto: true },
        { apart: true, context: new HttpContext().set(OWNED_HTTP_ERRORS, true) },
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => this.fleet.set(new Map((page.content ?? []).map((v) => [v.id, v]))),
        error: () => undefined,
      });
  }

  protected readonly cards = computed<readonly Card[]>(() => {
    const f = this.report().financial;
    return [
      { tone: 'orange', label: 'A receber', cents: f.accruedRevenueCents, hint: 'ainda a vencer' },
      { tone: 'white', label: 'Recebido', cents: f.grossRevenueCents, hint: 'estornos abatidos' },
      { tone: 'blue', label: 'Custos', cents: f.operatingCostCents, hint: 'custo operacional' },
      { tone: 'dark', label: 'Lucro', cents: f.netProfitCents, hint: f.netProfitCents < 0 ? 'prejuízo no período' : 'recebido menos custos' },
    ];
  });

  protected readonly monthly = computed<MonthlyPointDto[]>(() =>
    this.report().financial.monthlyRevenue.map((m) => ({ month: m.yearMonth, amountCents: m.revenueCents })),
  );
  protected readonly partial = computed(() => this.report().financial.monthlyRevenue.some((m) => m.isPartial));

  private readonly sources = computed(() => {
    const tab = this.carTab();
    if (tab === 'return') {
      return (this.reports.vehicleRoi()?.vehicles ?? []).map((v) => ({
        id: v.vehicleId,
        plate: v.plate,
        model: `${v.brand} ${v.model}`.trim(),
        earned: v.returnedCents,
        spent: v.costCents,
        value: v.netCents,
        sub: v.paybackReached
          ? 'Já se pagou'
          : v.costCents > 0
            ? `Falta voltar ${formatBrl(v.remainingToPaybackCents)}`
            : 'Sem preço de compra',
      }));
    }
    const ranking = this.report().vehicleRanking;
    return (tab === 'profit' ? ranking.topProfitable : ranking.topUnprofitable).map((v) => ({
      id: v.vehicleId,
      plate: v.plate,
      model: '',
      earned: v.revenueCents,
      spent: v.costCents,
      value: v.netCents,
      sub: `Rendeu ${formatBrl(v.revenueCents)}, custou ${formatBrl(v.costCents)}`,
    }));
  });

  protected readonly carRows = computed<readonly CarRow[]>(() => {
    const rows = this.sources();
    const fleet = this.fleet();
    const top = Math.max(1, ...rows.flatMap((r) => [r.earned, r.spent]));
    return rows.map((r) => {
      const known = fleet.get(r.id);
      const model = known?.model ?? r.model;
      return {
        id: r.id,
        name: model ? `${model} · ${formatPlate(r.plate)}` : formatPlate(r.plate),
        sub: r.sub,
        value: r.value,
        picture: known ?? { model: r.model },
        earned: (r.earned / top) * 100,
        spent: (r.spent / top) * 100,
      };
    });
  });

  protected readonly carEmpty = computed(() =>
    this.carTab() === 'loss' ? 'Nenhum veículo com prejuízo no período.' : 'Nenhum veículo para mostrar.',
  );

  protected readonly paid = computed<RankingLine[]>(() =>
    this.report().driverRanking.topRevenue.map((d, i) => ({
      id: d.driverId,
      name: formatPersonName(d.name),
      value: formatBrl(d.revenueCents),
      rank: i + 1,
    })),
  );

  /** "Cobranças R$ 300,00, perda R$ 700,00". Um servidor anterior à Perda fica com a frase de antes. */
  protected owed(d: DriverProblematicRow): string {
    const parts: [string, number][] = [
      ['Multas', d.unpaidFinesCents],
      ['Cobranças', d.unpaidChargesCents],
      ['Ajustes', d.unpaidAdjustmentsCents ?? 0],
      ['Perda', d.lossCents ?? 0],
    ];
    if (!this.report().losses) {
      return parts
        .filter(([, cents], i) => i < 2 || cents > 0)
        .map(([name, cents]) => `${name} ${formatBrl(cents)}`)
        .join(' · ');
    }
    return parts
      .filter(([, cents]) => cents > 0)
      .map(([name, cents], i) => `${i === 0 ? name : name.toLowerCase()} ${formatBrl(cents)}`)
      .join(', ');
  }

  protected readonly occupancy = computed(() => Math.round(this.report().operations.fleetOccupancyRate * 100));
  protected readonly occupancyBlocks = computed(() => Math.round(this.report().operations.fleetOccupancyRate * 10));

  protected readonly rentalsTotal = computed(() => {
    const o = this.report().operations;
    return o.activeRentalsCount + o.completedRentalsCount + o.canceledRentalsCount;
  });

  protected readonly rentals = computed<readonly Segment[]>(() => {
    const o = this.report().operations;
    const total = Math.max(1, this.rentalsTotal());
    return [
      { label: 'Ativos', count: o.activeRentalsCount, fill: 'bg-brand-blue' },
      { label: 'Concluídos', count: o.completedRentalsCount, fill: 'bg-emerald-500' },
      { label: 'Cancelados', count: o.canceledRentalsCount, fill: 'bg-fg-faint' },
    ].map((s) => ({ ...s, share: (s.count / total) * 100 }));
  });

  protected pickCarTab(tab: CarTab): void {
    this.carTab.set(tab);
    if (tab === 'return' && !this.reports.vehicleRoi() && !this.reports.vehicleRoiLoading()) {
      this.reports
        .loadVehicleRoi()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }
}
