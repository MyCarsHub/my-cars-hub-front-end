import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { BackLink } from '../../../components/core/back-link/back-link';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { KpiGlyph } from '../../../components/kpi-card/kpi-glyph';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { scheduleName } from '../../fines/lookup/fine-lookup-schedule';
import { dayMonth, monthName } from '../../fines/lookup/fine-lookup-usage-copy';
import { FineLookupMonthUsage } from '../../fines/lookup/fine-lookup-month-usage';
import { FineLookupSheets } from '../../fines/lookup/fine-lookup-sheets';
import { FineLookupSheetsController } from '../../fines/lookup/fine-lookup-sheets.controller';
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
 * os números do mês, a configuração e a última busca. As folhas e o estado delas são os do
 * cartão da página Multas (`FineLookupSheetsController`); nada de preço guardado aqui, todo
 * valor vem do servidor. Nunca diz de onde vêm os dados.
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
    FineLookupSheets,
  ],
  providers: [FineLookupSheetsController],
  templateUrl: './fines-finder-integration.html',
})
export class FinesFinderIntegration {
  protected readonly c = inject(FineLookupSheetsController);

  protected readonly name = FINES_FINDER_NAME;
  protected readonly actionButton = `${LOOKUP_OUTLINE_LOOK} ${SAME_WIDTH}`;
  protected readonly nowButton = `${LOOKUP_NOW_LOOK} ${SAME_WIDTH}`;
  protected readonly textLink = LOOKUP_TEXT_LINK;

  protected readonly state = computed<PageState>(() => {
    const s = this.c.settings();
    if (s === undefined) return 'loading';
    if (s === null) return 'error';
    return s.lookupEnabled ? 'data' : 'disabled';
  });

  protected readonly chip = computed(() => {
    const s = this.c.settings();
    if (!s || !s.lookupEnabled) return null;
    return { label: finderChip(s), tone: finderActive(s) ? ('green' as const) : ('neutral' as const) };
  });

  protected readonly month = computed(() => {
    const u = this.c.usage();
    return u ? monthName(u.month) : null;
  });

  protected readonly kpiLabel = computed(() => {
    const m = this.month();
    return m ? `Números de ${m}` : 'Números do mês';
  });

  /** "de R$ 50,00 de limite": o limite vem do servidor, em centavos. */
  protected readonly spendDetail = computed(() => {
    const u = this.c.usage();
    return u ? `de ${spendFact(u).cap} de limite` : null;
  });

  protected readonly finesDetail = computed(() => {
    const m = this.month();
    return m ? `em ${m}` : null;
  });

  protected readonly carsChecked = computed(() => {
    const u = this.c.usage();
    return u ? carsCheckedLabel(u.vehiclesChecked) : null;
  });

  protected readonly plan = computed(() => {
    const s = this.c.settings();
    return s ? scheduleName(s) : '';
  });

  protected readonly nextRun = computed(() => {
    const s = this.c.settings();
    if (!s || !finderActive(s)) return null;
    const at = s.nextRunDate ?? this.c.usage()?.nextPassAt ?? null;
    return at ? dayMonth(at) : null;
  });

  protected readonly lastRun = computed(() => {
    const run = this.c.usage()?.lastRun;
    return run ? lastRunRow(run) : null;
  });

  constructor() {
    this.c.savedToast = 'Buscador de multas atualizado.';
    this.c.load();
  }

  protected retry(): void {
    this.c.load();
  }
}
