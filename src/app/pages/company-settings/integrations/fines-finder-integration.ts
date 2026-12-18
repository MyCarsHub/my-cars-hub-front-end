import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DefaultPageLayout } from '../../../components/layout/default-page-layout/default-page-layout';
import { BackLink } from '../../../components/core/back-link/back-link';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { KpiGlyph } from '../../../components/kpi-card/kpi-glyph';
import { AlertBanner } from '../../../components/alert-banner/alert-banner';
import { SegmentedTabs } from '../../../components/core/segmented-tabs/segmented-tabs';
import { scheduleName } from '../../fines/lookup/fine-lookup-schedule';
import { fineLookupStatus } from '../../fines/lookup/fine-lookup-status';
import { FineLookupMonthUsage } from '../../fines/lookup/fine-lookup-month-usage';
import { FineLookupSheets } from '../../fines/lookup/fine-lookup-sheets';
import { FineLookupSheetsController } from '../../fines/lookup/fine-lookup-sheets.controller';
import {
  LOOKUP_NOW_LOOK,
  LOOKUP_OUTLINE_LOOK,
  LOOKUP_TEXT_LINK,
} from '../../fines/lookup/fine-lookup-row-card';
import { FINES_FINDER_NAME, finderActive, finderChip, spendFact } from './fines-finder.view';
import { FinesFinderStatsState } from './fines-finder-stats.state';
import { PERIOD_OPTIONS, periodNote } from './fines-finder-stats.view';
import { FinesFinderMonths } from './fines-finder-months';
import { FinesFinderRuns } from './fines-finder-runs';

/** Os botões dividem a linha no celular; a partir de 592 px ficam à direita, com a mesma largura. */
const SAME_WIDTH = 'inline-flex items-center justify-center flex-1 @min-[592px]:flex-none @min-[592px]:w-36';

type PageState = 'loading' | 'error' | 'disabled' | 'data';

/**
 * FEAT-0678 / FEAT-0676 — página do Buscador de multas nas Integrações (canvas
 * `MultRedIntegracaoMultas`): os cinco números do período, "Por mês", a configuração e as últimas
 * buscas. As folhas e o estado delas são os do cartão da página Multas
 * (`FineLookupSheetsController`); os números do período vêm de `FinesFinderStatsState`. Nada de
 * preço guardado nem somado aqui: todo valor vem do servidor. Nunca diz de onde vêm os dados.
 */
@Component({
  selector: 'app-fines-finder-integration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DefaultPageLayout,
    BackLink,
    StatusChip,
    KpiCard,
    KpiGlyph,
    AlertBanner,
    SegmentedTabs,
    FinesFinderMonths,
    FinesFinderRuns,
    FineLookupMonthUsage,
    FineLookupSheets,
  ],
  providers: [FineLookupSheetsController, FinesFinderStatsState],
  templateUrl: './fines-finder-integration.html',
})
export class FinesFinderIntegration {
  protected readonly c = inject(FineLookupSheetsController);
  protected readonly st = inject(FinesFinderStatsState);
  protected readonly periods = PERIOD_OPTIONS;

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

  protected readonly kpiLabel = computed(() => `Números do período: ${periodNote(this.st.period())}`);
  protected readonly monthsNote = computed(() => periodNote(this.st.period()));

  /**
   * O limite vale só para as avulsas do mês: fica ao lado do gasto delas (`manualSpentCents`),
   * não do total cobrado do período. Só com "Este mês"; os dois valores vêm do servidor.
   */
  protected readonly spendDetail = computed(() => {
    const u = this.c.usage();
    if (!u || this.st.period() !== 'MONTH') return null;
    const f = spendFact(u);
    return `Avulsas: ${f.spent} de ${f.cap}`;
  });

  protected readonly plan = computed(() => {
    const s = this.c.settings();
    return s ? scheduleName(s) : '';
  });

  /** A mesma "Próxima" do cartão da página Multas: só com a busca automática valendo. */
  protected readonly nextRun = computed(() => {
    const s = this.c.settings();
    return s ? fineLookupStatus(s, this.c.usage()).next : null;
  });

  constructor() {
    this.c.savedToast = 'Buscador de multas atualizado.';
    this.c.load();
    this.st.load();
  }

  protected retry(): void {
    this.c.load();
    this.st.load();
  }
}
