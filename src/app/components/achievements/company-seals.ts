import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { AchievementsService } from '../../services/achievements.service';
import { CompanyLevelCode, Seal, SealCode } from '../../types/achievements.types';
import { PageCard } from '../core/page-card/page-card';
import { StatusChip } from '../core/status-chip/status-chip';
import {
  LEVEL_ART,
  LEVEL_COPY,
  LEVEL_ORDER,
  SEAL_COPY,
  orderedSeals,
} from './achievements-copy';
import { CompanyLevel } from './company-level';
import { SealComponent } from './seal';

/** "Falta" no fundo da página (chip só texto, sem cinza aninhado), como na prancha. */
const MISSING_CHIP = 'bg-canvas text-fg-muted';

interface SealRow {
  code: SealCode;
  name: string;
  rule: string;
  earned: boolean;
  missing: string | null;
  bar: { percent: number; text: string } | null;
}

/**
 * Seção "Selos" das Configurações da Empresa (prancha `SelosConfigCel`): o nível atual, os três
 * níveis, os seis selos com o que falta e o selo que o motorista vê. Fica depois de Integrações.
 * Sem dado (GET falho) a seção não aparece. `/configuracoes#selos` ("Ver todos" do Dashboard)
 * rola até ela.
 */
@Component({
  selector: 'app-company-seals',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard, StatusChip, CompanyLevel, SealComponent],
  styleUrl: './achievements.css',
  host: { class: 'block scroll-mt-20', id: 'selos' },
  template: `
    @if (data(); as d) {
      <app-page-card title="Selos" data-company-seals>
        <div cardIcon class="p-2 bg-primary-low dark:bg-primary-500/15 rounded-lg">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
            class="text-primary-500 dark:text-primary-400" aria-hidden="true">
            <circle cx="12" cy="10" r="6" />
            <path d="M8.5 14.8 7 22l5-2.5 5 2.5-1.5-7.2" />
            <path d="M9.5 10l1.7 1.7 3.3-3.3" />
          </svg>
        </div>

        <div class="px-4 pb-4 sm:px-6 sm:pb-6">
          <div class="sx">
            <app-company-level [data]="d" heading="h3" headingId="seals-level-title" [inset]="true" />

            <div class="sx-g" data-levels>
              <p class="lv-eb">Níveis</p>
              <ul class="sx-l">
                @for (level of levels(); track level.code) {
                  <li class="sr">
                    <app-seal [art]="level.art" [earned]="level.reached" [size]="24" />
                    <span class="sr-tx">
                      <b>Nível {{ level.number }} · {{ level.name }}</b>
                      <span>{{ level.rule }}</span>
                    </span>
                    <app-status-chip class="sr-chip" [tone]="level.reached ? 'green' : 'neutral'"
                      [colorClass]="level.reached ? null : missingChip">{{ level.reached ? 'Conquistado' : 'Falta' }}</app-status-chip>
                  </li>
                }
              </ul>
            </div>

            <div class="sx-g" data-seals>
              <p class="lv-eb">Selos de conquista · {{ earnedCount() }} de {{ rows().length }}</p>
              <ul class="sx-l">
                @for (row of rows(); track row.code) {
                  <li class="sr s64" [attr.data-seal]="row.code">
                    <app-seal [art]="row.code" [earned]="row.earned" [size]="64" />
                    <span class="sr-tx">
                      <b>{{ row.name }}</b>
                      <span>{{ row.rule }}</span>
                      @if (row.bar; as bar) {
                        <span class="bar" role="img" [attr.aria-label]="bar.text">
                          <span class="bar-t" aria-hidden="true"><i [style.width.%]="bar.percent"></i></span>
                          <span class="bar-v" aria-hidden="true">{{ bar.text }}</span>
                        </span>
                      } @else if (row.missing; as m) {
                        <em>{{ m }}</em>
                      }
                    </span>
                    <app-status-chip class="sr-chip" [tone]="row.earned ? 'green' : 'neutral'"
                      [colorClass]="row.earned ? null : missingChip">{{ row.earned ? 'Conquistado' : 'Falta' }}</app-status-chip>
                  </li>
                }
              </ul>
            </div>

            <div class="sx-g" data-driver-seal>
              <p class="lv-eb">Para o motorista</p>
              <ul class="sx-l">
                <li class="sr s64">
                  <app-seal art="VERIFIED" [earned]="verified()" [size]="64" />
                  <span class="sr-tx">
                    <b>Locadora verificada MyCarsHub</b>
                    <span>Aparece no painel do motorista a partir do Nível 2.</span>
                  </span>
                  <app-status-chip class="sr-chip" [tone]="verified() ? 'green' : 'neutral'"
                    [colorClass]="verified() ? null : missingChip">{{ verified() ? 'Conquistado' : 'Falta' }}</app-status-chip>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </app-page-card>
    }
  `,
})
export class CompanySeals {
  private readonly service = inject(AchievementsService);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly missingChip = MISSING_CHIP;
  protected readonly data = computed(() => this.service.current());

  private readonly levelIndex = computed(() => {
    const code = this.data()?.level.code;
    return code ? LEVEL_ORDER.indexOf(code) : -1;
  });

  protected readonly levels = computed(() =>
    LEVEL_ORDER.map((code: CompanyLevelCode, i) => ({
      code,
      art: LEVEL_ART[code],
      ...LEVEL_COPY[code],
      reached: i <= this.levelIndex(),
    })),
  );

  /** O selo do motorista vale a partir do Nível 2. */
  protected readonly verified = computed(() => this.levelIndex() >= 1);

  protected readonly rows = computed<SealRow[]>(() => {
    const d = this.data();
    return d ? orderedSeals(d).map(toRow) : [];
  });
  protected readonly earnedCount = computed(() => this.rows().filter((r) => r.earned).length);

  private scrolled = false;

  constructor() {
    // Busca a cada abertura; se o menu acabou de pedir nesta navegação, usa a mesma resposta.
    this.service.refresh();

    effect(() => {
      if (!this.data() || this.scrolled || this.route.snapshot.fragment !== 'selos') return;
      this.scrolled = true;
      afterNextRender(
        () => {
          const el = this.host.nativeElement;
          if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' });
        },
        { injector: this.injector },
      );
    });
  }
}

function toRow(seal: Seal): SealRow {
  const copy = SEAL_COPY[seal.code];
  const progress = !seal.earned && seal.progress && seal.progress.target > 0 ? seal.progress : null;
  return {
    code: seal.code,
    name: copy.name,
    rule: copy.rule,
    earned: seal.earned,
    missing: seal.earned ? null : copy.missing,
    bar: progress
      ? {
          percent: Math.min(100, Math.max(0, (progress.current / progress.target) * 100)),
          text: `${progress.current} de ${progress.target}${copy.unit ? ' ' + copy.unit : ''}`,
        }
      : null,
  };
}
