import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, output } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import { UiNext } from '../../../services/ui-next.service';
import { ADVANCED_QUERY, planTitle } from './fine-lookup-copy';
import { FineLookupRowCard, LOOKUP_NOW_LOOK, LOOKUP_OUTLINE_LOOK, LOOKUP_TEXT_LINK } from './fine-lookup-row-card';
import { FineLookupSheets } from './fine-lookup-sheets';
import { FineLookupSheetsController } from './fine-lookup-sheets.controller';
import { fineLookupStatus } from './fine-lookup-status';

/** Os dois botões dividem a linha no celular; a partir de 592 px ficam à direita, com a mesma largura. */
const SAME_WIDTH = 'inline-flex items-center justify-center flex-1 @min-[592px]:flex-none @min-[592px]:w-36';
const ACTION_BUTTON = `${LOOKUP_OUTLINE_LOOK} ${SAME_WIDTH}`;
/** Canvas "Multas: redesenho (15/12)": "Buscar agora" verde sólido (emerald-700, AA), depois de "Editar". */
const NOW_BUTTON = `${LOOKUP_NOW_LOOK} ${SAME_WIDTH}`;

/**
 * FEAT-0652 — cartão "Busca de multas" no padrão de Vistorias (canvas "Padrão Vistorias
 * (14/12)", `MultVistCelular`/`MultVistComputador`): o cartão de linha neutro com o chip
 * do estado ("Ativa" ou "Sem busca automática", `fineLookupStatus`), UMA linha de resumo ("Mensal, nos carros alugados no mês · Próxima: 02/01"),
 * o link "<n> carros sem RENAVAM: completar" quando falta, e um botão outline "Editar" que
 * abre "Configurar a busca de multas" (FEAT-0617), onde moram a frequência, o limite, o uso do mês,
 * a última conferência e a nota de origem; "Ver buscas do mês" leva à folha de uso, só leitura. O gerente
 * troca "Editar" por "Ver", que abre essa mesma folha de uso.
 *
 * Canvas "Frequência e Buscar agora (14/12)", recolorido em "Multas: redesenho (15/12)":
 * "Buscar agora" verde sólido depois de "Editar"/"Ver"
 * (dono e gerente, a regra do botão do carro); o resumo leva o "quando" ("Mensal, todo dia 2")
 * e a próxima data do servidor. Canvas "Buscar agora em lote (15/12)": o botão abre a escolha
 * de um, vários ou todos os carros, a confirmação simples e o progresso carro a carro; com a
 * folha fechada, uma linha no cartão diz como vai o lote e reabre o progresso.
 *
 * As folhas e o estado delas moram no `FineLookupSheetsController` (o mesmo da página do
 * Buscador nas Integrações, FEAT-0678).
 *
 * Decisão do dono (14/12): com a busca desligada na plataforma o cartão some, como antes;
 * não existe estado "Desligada". Leitura de configuração que falha também esconde o cartão.
 */
@Component({
  selector: 'app-fine-lookup-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, FineLookupRowCard, FineLookupSheets, Icon],
  providers: [FineLookupSheetsController],
  host: { class: 'block empty:hidden' },
  template: `
    @if (visible()) {
      <app-fine-lookup-row-card
        title="Busca de multas"
        headingId="fine-lookup-card-title"
        [chip]="status()?.label ?? null"
        [active]="status()?.on ?? false"
        data-fine-lookup-card
      >
        <svg cardIcon xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
        </svg>

        @if (summary(); as line) {
          <p data-lookup-plan class="text-sm text-fg-muted leading-relaxed">{{ line }}</p>
        }

        @if (c.batchLine(); as line) {
          <p>
            <button
              type="button"
              data-lookup-batch
              aria-haspopup="dialog"
              class="inline-flex items-center gap-2 min-h-[44px] text-sm text-fg-muted text-left rounded
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              (click)="c.openProgress()"
            >
              @if (c.batchRunner.running()) {
                <span
                  class="size-4 flex-none rounded-full border-[3px] border-surface-sunken border-t-primary-500
                         animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                ></span>
              }
              {{ line }}
            </button>
          </p>
        }

        @if (c.missingRenavam(); as miss) {
          @if (miss.ids.length > 0) {
            <p>
              <button
                type="button"
                data-lookup-renavam
                [attr.aria-haspopup]="miss.ids.length === 1 ? null : 'dialog'"
                [class]="textLink"
                (click)="c.completeRenavam(miss.ids)"
              >{{ miss.title }}: completar</button>
            </p>
          } @else {
            <p data-lookup-renavam class="text-sm text-fg-muted leading-relaxed">{{ miss.title }}</p>
          }
        }

        @if (next() && (c.canEdit() || c.seesSpending())) {
          <div cardAction class="flex flex-wrap gap-2 shrink-0 w-full @min-[592px]:w-auto" data-lookup-actions>
            @if (c.canEdit()) {
              <button type="button" appButton="neutral" class="min-w-fit grow basis-2/5 @min-[592px]:basis-auto" data-lookup-frequency
                aria-haspopup="dialog" aria-label="Editar busca de multas" (click)="c.openFrequency(false)">Editar</button>
            } @else {
              <button type="button" appButton="neutral" class="min-w-fit grow basis-2/5 @min-[592px]:basis-auto" data-lookup-view
                aria-haspopup="dialog" aria-label="Ver busca de multas" (click)="c.openUsage()">Ver</button>
            }
            @if (c.canLookupNow()) {
              <button type="button" appButton="positive" class="min-w-fit grow basis-2/5 @min-[592px]:basis-auto" data-lookup-now
                aria-haspopup="dialog" (click)="c.openLookupNow()"><app-icon name="search" /> Buscar agora</button>
            }
          </div>
        } @else if (c.canEdit() || c.seesSpending()) {
          <div cardAction class="flex gap-2 shrink-0 w-full @min-[592px]:w-auto" data-lookup-actions>
            @if (c.canEdit()) {
              <button
                type="button"
                data-lookup-frequency
                aria-haspopup="dialog"
                aria-label="Editar busca de multas"
                [class]="actionButton"
                (click)="c.openFrequency(false)"
              >Editar</button>
            } @else {
              <button
                type="button"
                data-lookup-view
                aria-haspopup="dialog"
                aria-label="Ver busca de multas"
                [class]="actionButton"
                (click)="c.openUsage()"
              >Ver</button>
            }
            <!-- Canvas 15/12: "Buscar agora" (verde) abre a escolha de um, vários ou todos os carros. -->
            @if (c.canLookupNow()) {
              <button
                type="button"
                data-lookup-now
                aria-haspopup="dialog"
                [class]="nowButton"
                (click)="c.openLookupNow()"
              >Buscar agora</button>
            }
          </div>
        }
      </app-fine-lookup-row-card>

      <app-fine-lookup-sheets />
    }
  `,
})
export class FineLookupCard {
  protected readonly c = inject(FineLookupSheetsController);
  private readonly route = inject(ActivatedRoute, { optional: true });

  protected readonly next = inject(UiNext).on;
  protected readonly actionButton = ACTION_BUTTON;
  protected readonly nowButton = NOW_BUTTON;
  protected readonly textLink = LOOKUP_TEXT_LINK;

  /** Um lote terminou: a lista de multas relê. */
  readonly searched = output<void>();

  /** O cartão só existe com a busca ligada na plataforma. */
  protected readonly visible = computed(() => {
    const s = this.c.settings();
    return s && s.lookupEnabled ? s : null;
  });

  /** Mesma fonte do Buscador: sem frequência, chip "Sem busca automática" e nenhuma "Próxima". */
  protected readonly status = computed(() => {
    const s = this.c.settings();
    return s ? fineLookupStatus(s, this.c.usage()) : null;
  });

  /** Ligada: "Mensal, todo dia 2, nos carros alugados no mês · Próxima: 02/01". Desligada, o chip já diz. */
  protected readonly summary = computed(() => {
    const s = this.c.settings();
    const st = this.status();
    if (!s || !st?.on) return null;
    if (this.next()) {
      // "Toda segunda, nos carros…": o dia já diz a frequência.
      const plan = planTitle(s).replace(/^[^,]+, t(od[ao] )/, 'T$1');
      return st.next ? `${plan}. Próxima em ${st.next}.` : `${plan}.`;
    }
    return st.next ? `${planTitle(s)} · Próxima: ${st.next}` : planTitle(s);
  });

  constructor() {
    this.c.load(() => {
      if (this.c.canEdit() && this.route?.snapshot.queryParamMap.get('limite') === ADVANCED_QUERY.limite) {
        this.c.openFrequency(true);
      }
    });
    this.c.batchFinished.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.searched.emit());
  }
}
