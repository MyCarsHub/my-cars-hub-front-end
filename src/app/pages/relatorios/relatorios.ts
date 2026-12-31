import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { DefaultPageLayout } from '../../components/layout/default-page-layout/default-page-layout';
import { PageCard } from '../../components/core/page-card/page-card';
import { AlertBanner } from '../../components/alert-banner/alert-banner';
import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { ReportsService } from '../../services/reports.service';
import { REPORT_LABELS } from '../../types/reports.types';
import {
  exportReportExcel,
  exportReportPdf,
  reportToMarkdown,
} from '../../utils/reports-export';
import { BarChart, BarDatum } from '../../components/charts/bar-chart/bar-chart';
import { MonthlyBillingChart } from '../../pages/dashboard/components/monthly-billing-chart';
import { MonthlyPointDto } from '../../types/dashboard.types';
import { KpiCard } from '../../components/kpi-card/kpi-card';
import { ExpenseBreakdown } from '../../components/expense-breakdown/expense-breakdown';
import {
  FilterChipGroup,
  FilterChipOption,
} from '../../components/filter-chip-group/filter-chip-group';
import { formatPersonName, formatPlate } from '../../utils/display-format';
import { ActionsMenu } from '../../components/core/actions-menu/actions-menu';
import { Button } from '../../components/core/button/button';
import { DetailLoading } from '../../components/core/detail-loading/detail-loading';
import { UiNext } from '../../services/ui-next.service';
import { ReportsBoard } from './components/reports-board';

/** Presets de período. `'custom'` não é um chip: é o estado das datas manuais. */
type ReportPreset = 'thisMonth' | 'lastMonth' | 'last30' | 'thisYear';

const PRESET_CHIPS: readonly FilterChipOption<ReportPreset | 'custom'>[] = [
  { value: 'thisMonth', label: 'Este mês' },
  { value: 'lastMonth', label: 'Mês passado' },
  { value: 'last30', label: 'Últimos 30 dias' },
  { value: 'thisYear', label: 'Este ano' },
];

/** Visual novo: o intervalo manual é um chip, e as datas só aparecem nele. */
const NEXT_CHIPS: readonly FilterChipOption<ReportPreset | 'custom'>[] = [
  ...PRESET_CHIPS,
  { value: 'custom', label: 'Personalizado' },
];

function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

@Component({
  selector: 'app-relatorios',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DefaultPageLayout,
    PageCard,
    FormsModule,
    BarChart,
    MonthlyBillingChart,
    AlertBanner,
    FilterChipGroup,
    KpiCard,
    ExpenseBreakdown,
    ActionsMenu,
    Button,
    DetailLoading,
    ReportsBoard,
  ],
  templateUrl: './relatorios.html',
})
export class Relatorios implements OnInit {
  private readonly reportsService = inject(ReportsService);
  private readonly notifications = inject(NotificationService);
  private readonly apiErrors = inject(ApiErrorService);

  protected readonly labels = REPORT_LABELS;
  protected readonly report = this.reportsService.overview;
  protected readonly loading = this.reportsService.loading;

  /**
   * Falha ao CARREGAR o relatório. Superfície única: banner inline. O interceptor
   * não toasta 4xx e `messageFor()` reivindica o erro, desarmando o safety net.
   */
  protected readonly error = signal<string | null>(null);

  /**
   * Validação do intervalo de datas (De > Até). Inline, ao lado dos campos —
   * nunca toast: é erro de campo, não de rede.
   */
  protected readonly rangeError = signal<string | null>(null);

  protected readonly from = signal<string>('');
  protected readonly to = signal<string>('');
  protected readonly exporting = signal<'pdf' | 'excel' | 'md' | null>(null);
  protected readonly presetChips = PRESET_CHIPS;
  protected readonly nextChips = NEXT_CHIPS;
  protected readonly next = inject(UiNext).on;
  protected readonly activePreset = signal<ReportPreset | 'custom'>('lastMonth');

  protected readonly formatBRL = (cents: number): string =>
    new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 2,
    }).format((cents ?? 0) / 100);

  protected readonly formatPct = (v: number): string =>
    `${(v * 100).toFixed(1).replace('.', ',')}%`;

  protected readonly fmtYearMonth = (ym: string): string => {
    const [y, m] = ym.split('-');
    const names = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    return `${names[parseInt(m, 10) - 1]}/${y.slice(2)}`;
  };

  /** Adapts reports MonthlyPoint[] to the dashboard MonthlyPointDto[] shape. */
  protected readonly monthlyRevenueSeries = computed<MonthlyPointDto[]>(() => {
    const r = this.report();
    if (!r) return [];
    return r.financial.monthlyRevenue.map((m) => ({
      month: m.yearMonth,
      amountCents: m.revenueCents,
    }));
  });

  protected readonly hasPartialMonth = computed<boolean>(() => {
    const r = this.report();
    return !!r && r.financial.monthlyRevenue.some((m) => m.isPartial);
  });

  /** Top vehicles by net profit — rendered as horizontal bar chart. */
  protected readonly topProfitableBars = computed<BarDatum[]>(() => {
    const r = this.report();
    if (!r) return [];
    return r.vehicleRanking.topProfitable.map((v) => ({
      label: formatPlate(v.plate),
      value: v.netCents,
      hint: `Receita ${this.formatBRL(v.revenueCents)} · Custo ${this.formatBRL(v.costCents)}`,
    }));
  });

  /** Vehicles with cost > revenue — rendered as horizontal bar chart. */
  protected readonly topUnprofitableBars = computed<BarDatum[]>(() => {
    const r = this.report();
    if (!r) return [];
    return r.vehicleRanking.topUnprofitable.map((v) => ({
      label: formatPlate(v.plate),
      value: Math.abs(v.netCents),
      hint: `Receita ${this.formatBRL(v.revenueCents)} · Custo ${this.formatBRL(v.costCents)}`,
    }));
  });

  /** Top drivers by revenue — rendered as horizontal bar chart. */
  protected readonly topDriverRevenueBars = computed<BarDatum[]>(() => {
    const r = this.report();
    if (!r) return [];
    return r.driverRanking.topRevenue.map((d) => ({
      label: formatPersonName(d.name),
      value: d.revenueCents,
    }));
  });

  /** Problematic drivers — total owed (fines + charges) rendered as horizontal bar chart. */
  protected readonly topProblematicDriverBars = computed<BarDatum[]>(() => {
    const r = this.report();
    if (!r) return [];
    return r.driverRanking.topProblematic.map((d) => ({
      label: formatPersonName(d.name),
      value: d.totalProblematicCents,
      // V141: o total já inclui os ajustes; a dica os mostra como terceira parte para fechar a conta.
      hint:
        `Multas ${this.formatBRL(d.unpaidFinesCents)} · Cobranças ${this.formatBRL(d.unpaidChargesCents)}` +
        ((d.unpaidAdjustmentsCents ?? 0) > 0 ? ` · Ajustes ${this.formatBRL(d.unpaidAdjustmentsCents ?? 0)}` : '') +
        ((d.lossCents ?? 0) > 0 ? ` · Perda ${this.formatBRL(d.lossCents ?? 0)}` : ''),
    }));
  });

  protected readonly netIsPositive = computed<boolean>(() => {
    const r = this.report();
    return !!r && r.financial.netProfitCents >= 0;
  });

  /** Nenhuma atividade financeira no período: sem receita paga, sem custos, sem receita a receber. */
  protected readonly hasNoFinancialActivity = computed<boolean>(() => {
    const r = this.report();
    if (!r) return false;
    const f = r.financial;
    return (
      (f.grossRevenueCents ?? 0) === 0 &&
      (f.operatingCostCents ?? 0) === 0 &&
      (f.accruedRevenueCents ?? 0) === 0
    );
  });

  ngOnInit(): void {
    // Default: último mês
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    this.from.set(toIso(first));
    this.to.set(toIso(last));
    this.load();
  }

  protected setPreset(preset: ReportPreset | 'custom'): void {
    if (preset === 'custom') {
      if (this.next()) this.activePreset.set('custom');
      return;
    }
    const now = new Date();
    let f: Date;
    let t: Date;
    switch (preset) {
      case 'thisMonth':
        f = new Date(now.getFullYear(), now.getMonth(), 1);
        t = now;
        break;
      case 'lastMonth':
        f = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        t = new Date(now.getFullYear(), now.getMonth(), 0);
        break;
      case 'last30':
        f = new Date(now);
        f.setDate(f.getDate() - 30);
        t = now;
        break;
      case 'thisYear':
        f = new Date(now.getFullYear(), 0, 1);
        t = now;
        break;
    }
    this.from.set(toIso(f));
    this.to.set(toIso(t));
    this.activePreset.set(preset);
    this.load();
  }

  protected load(): void {
    const f = this.from();
    const t = this.to();
    this.rangeError.set(null);
    if (!f || !t) {
      this.rangeError.set('Informe as datas inicial e final do período.');
      return;
    }
    if (f > t) {
      this.rangeError.set('A data inicial não pode ser maior que a final.');
      return;
    }
    this.error.set(null);
    this.reportsService.loadOverview(f, t).subscribe({
      error: (err: HttpErrorResponse) =>
        this.error.set(this.apiErrors.messageFor(err, 'Não foi possível carregar o relatório.')),
    });
  }

  protected exportPdf(): void {
    const r = this.report();
    if (!r) return;
    this.exporting.set('pdf');
    try {
      exportReportPdf(r);
      this.notifications.success('PDF gerado.');
    } catch {
      this.notifications.error('Não foi possível gerar o PDF.');
    } finally {
      this.exporting.set(null);
    }
  }

  protected exportExcel(): void {
    const r = this.report();
    if (!r) return;
    this.exporting.set('excel');
    try {
      exportReportExcel(r);
      this.notifications.success('Excel gerado.');
    } catch {
      this.notifications.error('Não foi possível gerar o Excel.');
    } finally {
      this.exporting.set(null);
    }
  }

  protected async copyMarkdown(): Promise<void> {
    const r = this.report();
    if (!r) return;
    this.exporting.set('md');
    try {
      const md = reportToMarkdown(r);
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(md);
        this.notifications.success('Markdown copiado — cole em ChatGPT / Claude / Gemini.');
      } else {
        // Fallback: cria textarea temporária
        const ta = document.createElement('textarea');
        ta.value = md;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        this.notifications.success('Markdown copiado.');
      }
    } catch {
      this.notifications.error('Não foi possível copiar o Markdown.');
    } finally {
      this.exporting.set(null);
    }
  }
}
