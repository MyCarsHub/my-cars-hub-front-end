import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { BackLink } from '../../../components/core/back-link/back-link';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { KpiGlyph } from '../../../components/kpi-card/kpi-glyph';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { FineLookupNowRunner } from '../../../services/fine-lookup-now-runner.service';
import { FineLookupBatchRunner } from '../../../services/fine-lookup-batch-runner.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { missingRenavam } from '../../../types/fine-lookup-pending-fields';
import { scheduleName } from '../../fines/lookup/fine-lookup-schedule';
import { dayMonth, monthName } from '../../fines/lookup/fine-lookup-usage-copy';
import { FineLookupMonthUsage } from '../../fines/lookup/fine-lookup-month-usage';
import { FineLookupNowModal, LookupNowClosed, LookupNowStep } from '../../fines/lookup/fine-lookup-now-modal';
import { FineLookupRenavamSheet } from '../../fines/lookup/fine-lookup-renavam-sheet';
import { FineLookupSheet } from '../../fines/lookup/fine-lookup-sheet';
import { FineLookupUsageSheet } from '../../fines/lookup/fine-lookup-usage-sheet';
import {
  LOOKUP_NOW_LOOK,
  LOOKUP_OUTLINE_LOOK,
  LOOKUP_TEXT_LINK,
} from '../../fines/lookup/fine-lookup-row-card';
import {
  FINES_FINDER_NAME,
  carsCheckedLabel,
  finderActive,
  finderChip,
  lastRunRow,
  spendFact,
} from './fines-finder.view';

/** Os botões dividem a linha no celular; a partir de 592 px ficam à direita, com a mesma largura. */
const SAME_WIDTH = 'inline-flex items-center justify-center flex-1 @min-[592px]:flex-none @min-[592px]:w-36';

type PageState = 'loading' | 'error' | 'disabled' | 'data';

/**
 * FEAT-0678 — página do Buscador de multas nas Integrações (canvas `MultRedIntegracaoMultas`):
 * os números do mês, a configuração e a última busca. Reaproveita as folhas da página Multas
 * (configurar, uso do mês, "Buscar agora" e RENAVAM); nada de preço guardado aqui, todo valor vem
 * do servidor. Nunca diz de onde vêm os dados.
 *
 * Fica de fora até o backend entregar (FEAT-0676): o período (3 meses, tudo), a tabela por mês,
 * o valor e os pontos das multas achadas e a lista das últimas buscas.
 */
@Component({
  selector: 'app-fines-finder-integration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DefaultPageLayout,
    BackLink,
    StatusChip,
    KpiCard,
    KpiGlyph,
    AlertBanner,
    FineLookupMonthUsage,
    FineLookupSheet,
    FineLookupUsageSheet,
    FineLookupNowModal,
    FineLookupRenavamSheet,
  ],
  templateUrl: './fines-finder-integration.html',
})
export class FinesFinderIntegration {
  private readonly settingsService = inject(FineLookupSettingsService);
  private readonly lookupService = inject(FineLookupService);
  private readonly runner = inject(FineLookupNowRunner);
  protected readonly batchRunner = inject(FineLookupBatchRunner);
  private readonly toasts = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly name = FINES_FINDER_NAME;
  protected readonly actionButton = `${LOOKUP_OUTLINE_LOOK} ${SAME_WIDTH}`;
  protected readonly nowButton = `${LOOKUP_NOW_LOOK} ${SAME_WIDTH}`;
  protected readonly textLink = LOOKUP_TEXT_LINK;

  /** `undefined` = lendo; `null` = falhou. */
  protected readonly settings = signal<FineLookupSettings | null | undefined>(undefined);
  protected readonly usage = signal<FineLookupUsage | null>(null);
  protected readonly sheet = signal<'frequency' | 'usage' | 'renavam' | 'now' | null>(null);
  protected readonly nowStart = signal<LookupNowStep>('pick');
  protected readonly startAdvanced = signal(false);
  private readonly pending = signal<'usage' | 'advanced' | null>(null);

  /** "Ver como" do admin: a busca é paga pela plataforma. */
  protected readonly platformPaid = inject(ImpersonationService).active;
  /** Só o dono grava (o backend devolve 403 aos outros); o gerente lê. */
  protected readonly canEdit = signal(inject(SessionService).getCompanyRoleFromToken() === 'OWNER');

  protected readonly state = computed<PageState>(() => {
    const s = this.settings();
    if (s === undefined) return 'loading';
    if (s === null) return 'error';
    return s.lookupEnabled ? 'data' : 'disabled';
  });

  protected readonly chip = computed(() => {
    const s = this.settings();
    if (!s || !s.lookupEnabled) return null;
    return { label: finderChip(s), tone: finderActive(s) ? ('green' as const) : ('neutral' as const) };
  });

  protected readonly month = computed(() => {
    const u = this.usage();
    return u ? monthName(u.month) : null;
  });

  protected readonly kpiLabel = computed(() => {
    const m = this.month();
    return m ? `Números de ${m}` : 'Números do mês';
  });

  /** "de R$ 50,00 de limite": o limite vem do servidor, em centavos. */
  protected readonly spendDetail = computed(() => {
    const u = this.usage();
    return u ? `de ${spendFact(u).cap} de limite` : null;
  });

  protected readonly finesDetail = computed(() => {
    const m = this.month();
    return m ? `em ${m}` : null;
  });

  protected readonly carsChecked = computed(() => {
    const u = this.usage();
    return u ? carsCheckedLabel(u.vehiclesChecked) : null;
  });

  protected readonly plan = computed(() => {
    const s = this.settings();
    return s ? scheduleName(s) : '';
  });

  protected readonly nextRun = computed(() => {
    const s = this.settings();
    if (!s || !finderActive(s)) return null;
    const at = s.nextRunDate ?? this.usage()?.nextPassAt ?? null;
    return at ? dayMonth(at) : null;
  });

  protected readonly lastRun = computed(() => {
    const run = this.usage()?.lastRun;
    return run ? lastRunRow(run) : null;
  });

  protected readonly canLookupNow = computed(() => {
    const u = this.usage();
    return !!u && u.lookupEnabled && u.manualAvailable;
  });

  protected readonly missingIds = computed(() => missingRenavam(this.settings())?.ids ?? null);

  protected readonly missingRenavam = computed(() => {
    const miss = missingRenavam(this.settings());
    if (!miss || miss.count <= 0) return null;
    const title = miss.count === 1 ? '1 carro sem RENAVAM' : `${miss.count} carros sem RENAVAM`;
    return { title, ids: miss.ids };
  });

  constructor() {
    this.load();
    // A busca segue depois de a folha fechar: o fim dela relê o gasto do mês.
    this.runner.settled.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadUsage());
    this.batchRunner.finished.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadUsage());
  }

  protected load(): void {
    this.settings.set(undefined);
    this.settingsService
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (s) => this.settings.set(s), error: () => this.settings.set(null) });
    this.loadUsage();
  }

  protected openFrequency(advanced: boolean): void {
    this.startAdvanced.set(advanced);
    this.sheet.set('frequency');
  }

  protected openUsage(): void {
    this.sheet.set('usage');
  }

  protected openLookupNow(): void {
    this.nowStart.set(this.batchRunner.running() ? 'progress' : 'pick');
    this.sheet.set('now');
  }

  protected requestUsage(): void {
    this.pending.set('usage');
  }

  protected requestAdvanced(): void {
    this.pending.set('advanced');
  }

  protected onSheetClosed(): void {
    const next = this.pending();
    this.pending.set(null);
    this.sheet.set(null);
    if (next === 'usage') this.sheet.set('usage');
    else if (next === 'advanced') this.openFrequency(true);
  }

  protected onNowClosed(ev: LookupNowClosed): void {
    if (ev.step === 'progress' && this.batchRunner.done()) this.batchRunner.clear();
    this.sheet.set(null);
    if (ev.raiseLimit) this.openFrequency(true);
  }

  protected onSaved(next: FineLookupSettings): void {
    this.settings.set(next);
    this.toasts.success('Buscador de multas atualizado.');
    this.loadUsage();
  }

  protected onRefreshed(next: FineLookupSettings): void {
    this.settings.set(next);
  }

  protected completeRenavam(ids: readonly string[]): void {
    if (ids.length === 1) {
      void this.router.navigate(['/veiculos', ids[0], 'editar']);
      return;
    }
    this.sheet.set('renavam');
  }

  protected closeSheet(): void {
    this.sheet.set(null);
  }

  private loadUsage(): void {
    this.lookupService
      .usage()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (u) => this.usage.set(u), error: () => this.usage.set(null) });
  }
}
