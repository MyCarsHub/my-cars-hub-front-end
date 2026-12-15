import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { NotificationService } from '../../../services/notification.service';
import { NotificationFeedService } from '../../../services/notification-feed.service';
import { SessionService } from '../../../services/session.service';
import { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { missingRenavam } from '../../../types/fine-lookup-pending-fields';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { ADVANCED_QUERY, planTitle } from './fine-lookup-copy';
import { FineLookupNowRunner } from '../../../services/fine-lookup-now-runner.service';
import { FineLookupBatchRunner } from '../../../services/fine-lookup-batch-runner.service';
import { ImpersonationService } from '../../../services/impersonation.service';
import { FineLookupBatchConfirmSheet } from './fine-lookup-batch-confirm-sheet';
import { FineLookupBatchProgressSheet } from './fine-lookup-batch-progress-sheet';
import { PickedCar, carsLabel, foundText } from './fine-lookup-batch-plan';
import { FineLookupCarPickerSheet } from './fine-lookup-car-picker-sheet';
import { FineLookupRenavamSheet } from './fine-lookup-renavam-sheet';
import { FineLookupRowCard, LOOKUP_NOW_LOOK, LOOKUP_OUTLINE_LOOK, LOOKUP_TEXT_LINK } from './fine-lookup-row-card';
import { FineLookupSheet } from './fine-lookup-sheet';
import { FineLookupUsageSheet } from './fine-lookup-usage-sheet';
import { companySummaryLine } from './fine-lookup-usage-copy';

/** Os dois botões dividem a linha no celular; a partir de 592 px ficam do tamanho do texto. */
const ACTION_BUTTON = `${LOOKUP_OUTLINE_LOOK} flex-1 @min-[592px]:flex-none`;
/** Canvas "Multas: redesenho (15/12)": "Buscar agora" verde sólido (emerald-700, AA), depois de "Editar". */
const NOW_BUTTON = `${LOOKUP_NOW_LOOK} flex-1 @min-[592px]:flex-none`;

/**
 * FEAT-0652 — cartão "Busca de multas" no padrão de Vistorias (canvas "Padrão Vistorias
 * (14/12)", `MultVistCelular`/`MultVistComputador`): o cartão de linha neutro com o chip
 * "Ativa", UMA linha de resumo ("Mensal, em todos os carros com RENAVAM · Próxima: 02/01"),
 * o link "<n> carros sem RENAVAM: completar" quando falta, e um botão outline "Editar" que
 * abre a folha de frequência (FEAT-0617), onde moram a última conferência, o gasto do mês,
 * Avançado e a nota de origem; "Ver buscas do mês" leva à folha de uso, só leitura. O gerente
 * troca "Editar" por "Ver", que abre essa mesma folha de uso.
 *
 * Canvas "Frequência e Buscar agora (14/12)", recolorido em "Multas: redesenho (15/12)":
 * "Buscar agora" verde sólido depois de "Editar"/"Ver"
 * (dono e gerente, a regra do botão do carro); o resumo leva o "quando" ("Mensal, todo dia 2")
 * e a próxima data do servidor. Canvas "Buscar agora em lote (15/12)": o botão abre a escolha
 * de um, vários ou todos os carros, a confirmação simples e o progresso carro a carro; com a
 * folha fechada, uma linha no cartão diz como vai o lote e reabre o progresso.
 *
 * Decisão do dono (14/12): com a busca desligada na plataforma o cartão some, como antes;
 * não existe estado "Desligada". Leitura de configuração que falha também esconde o cartão.
 */
@Component({
  selector: 'app-fine-lookup-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FineLookupRowCard,
    FineLookupSheet,
    FineLookupRenavamSheet,
    FineLookupUsageSheet,
    FineLookupCarPickerSheet,
    FineLookupBatchConfirmSheet,
    FineLookupBatchProgressSheet,
  ],
  host: { class: 'block empty:hidden' },
  template: `
    @if (visible(); as s) {
      <app-fine-lookup-row-card
        title="Busca de multas"
        headingId="fine-lookup-card-title"
        chip="Ativa"
        data-fine-lookup-card
      >
        <svg cardIcon xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
        </svg>

        <p data-lookup-plan class="text-sm text-fg-muted leading-relaxed">{{ summary() }}</p>

        @if (batchLine(); as line) {
          <p>
            <button
              type="button"
              data-lookup-batch
              aria-haspopup="dialog"
              class="inline-flex items-center gap-2 min-h-[44px] text-sm text-fg-muted text-left rounded
                     focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              (click)="sheet.set('progress')"
            >
              @if (batchRunner.running()) {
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

        @if (missingRenavam(); as miss) {
          @if (miss.ids.length > 0) {
            <p>
              <button
                type="button"
                data-lookup-renavam
                [attr.aria-haspopup]="miss.ids.length === 1 ? null : 'dialog'"
                [class]="textLink"
                (click)="completeRenavam(miss.ids)"
              >{{ miss.title }}: completar</button>
            </p>
          } @else {
            <p data-lookup-renavam class="text-sm text-fg-muted leading-relaxed">{{ miss.title }}</p>
          }
        }

        @if (canEdit() || usage()) {
          <div cardAction class="flex gap-2 shrink-0 w-full @min-[592px]:w-auto" data-lookup-actions>
            @if (canEdit()) {
              <button
                type="button"
                data-lookup-frequency
                aria-haspopup="dialog"
                aria-label="Editar busca de multas"
                [class]="actionButton"
                (click)="openFrequency(false)"
              >Editar</button>
            } @else {
              <button
                type="button"
                data-lookup-view
                aria-haspopup="dialog"
                aria-label="Ver busca de multas"
                [class]="actionButton"
                (click)="sheet.set('usage')"
              >Ver</button>
            }
            <!-- Canvas 15/12: "Buscar agora" (verde) abre a escolha de um, vários ou todos os carros. -->
            @if (canLookupNow()) {
              <button
                type="button"
                data-lookup-now
                aria-haspopup="dialog"
                [class]="nowButton"
                (click)="openLookupNow()"
              >Buscar agora</button>
            }
          </div>
        }
      </app-fine-lookup-row-card>

      @switch (sheet()) {
        @case ('frequency') {
          <app-fine-lookup-sheet
            [settings]="s"
            [usage]="usage()"
            [startAdvanced]="startAdvanced()"
            (saved)="onSaved($event)"
            (refreshed)="settings.set($event)"
            (usageRequested)="pending.set('usage')"
            (closed)="onSheetClosed()"
          />
        }
        @case ('usage') {
          @if (usage(); as u) {
            <app-fine-lookup-usage-sheet
              [usage]="u"
              [isOwner]="canEdit()"
              (changeCapRequested)="pending.set('advanced')"
              (closed)="onSheetClosed()"
            />
          }
        }
        @case ('pick') {
          @if (usage(); as u) {
            <app-fine-lookup-car-picker-sheet
              [missingIds]="missingIds()"
              [priceCents]="u.manualUnitPriceCents"
              [platformPaid]="platformPaid()"
              [blocked]="blocked()"
              [preselected]="preselected()"
              (picked)="onPicked($event)"
              (closed)="onSheetClosed()"
            />
          }
        }
        @case ('confirm') {
          @if (usage(); as u) {
            <app-fine-lookup-batch-confirm-sheet
              [cars]="cars()"
              [usage]="u"
              [isOwner]="canEdit()"
              [platformPaid]="platformPaid()"
              (started)="pending.set('progress')"
              (blocked)="onBlocked($event)"
              (raiseLimit)="pending.set('advanced')"
              (closed)="onSheetClosed()"
            />
          }
        }
        @case ('progress') {
          <app-fine-lookup-batch-progress-sheet (closed)="onProgressClosed()" />
        }
        @case ('renavam') {
          @if (missingRenavam(); as miss) {
            <app-fine-lookup-renavam-sheet [vehicleIds]="miss.ids" (closed)="sheet.set(null)" />
          }
        }
      }
    }
  `,
})
export class FineLookupCard {
  private readonly settingsService = inject(FineLookupSettingsService);
  private readonly lookupService = inject(FineLookupService);
  private readonly runner = inject(FineLookupNowRunner);
  protected readonly batchRunner = inject(FineLookupBatchRunner);
  private readonly session = inject(SessionService);
  private readonly toasts = inject(NotificationService);
  private readonly feed = inject(NotificationFeedService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly actionButton = ACTION_BUTTON;
  protected readonly nowButton = NOW_BUTTON;
  protected readonly textLink = LOOKUP_TEXT_LINK;

  protected readonly settings = signal<FineLookupSettings | null>(null);
  protected readonly usage = signal<FineLookupUsage | null>(null);
  protected readonly sheet = signal<
    'frequency' | 'usage' | 'renavam' | 'pick' | 'confirm' | 'progress' | null
  >(null);
  protected readonly startAdvanced = signal(false);
  /** A folha que abre quando a atual terminar de fechar (uso ↔ frequência com Avançado). */
  protected readonly pending = signal<
    'usage' | 'advanced' | 'pick' | 'confirm' | 'progress' | null
  >(null);
  /** Os carros escolhidos: a confirmação abre com eles. */
  protected readonly cars = signal<readonly PickedCar[]>([]);
  /** Carros que o servidor recusou no último envio (id → código): voltam apagados na escolha. */
  protected readonly blocked = signal<ReadonlyMap<string, string>>(new Map());
  /** Depois da recusa, a escolha reabre com o resto marcado. */
  protected readonly preselected = signal<readonly string[]>([]);

  /** Um lote terminou: a lista de multas relê. */
  readonly searched = output<void>();

  /**
   * "Ver como" do admin: a busca é paga pela plataforma e não usa o limite da locadora. O
   * interceptor de impersonação deixa passar só os POST do "Buscar agora"
   * (`IMPERSONATION_ANY_MODE_WRITES`).
   */
  protected readonly platformPaid = inject(ImpersonationService).active;

  /** Só o dono grava (o backend devolve 403 aos outros); o gerente lê. */
  protected readonly canEdit = signal(this.session.getCompanyRoleFromToken() === 'OWNER');

  /** O cartão só existe com a busca ligada na plataforma. */
  protected readonly visible = computed(() => {
    const s = this.settings();
    return s && s.lookupEnabled ? s : null;
  });

  protected readonly summary = computed(() => {
    const s = this.settings();
    return s ? companySummaryLine(planTitle(s), this.usage(), s.nextRunDate ?? null) : '';
  });

  /**
   * "Buscar agora" da frota: a mesma regra do botão do carro (dono e gerente buscam), com o
   * extra disponível no billing. O limite de gasto aparece na confirmação, não aqui.
   */
  protected readonly canLookupNow = computed(() => {
    const u = this.usage();
    return !!u && u.lookupEnabled && u.manualAvailable;
  });

  protected readonly missingIds = computed(() => missingRenavam(this.settings())?.ids ?? null);

  /** "Buscando 4 carros: 2 de 4 prontos · Ver" com a folha de progresso fechada. */
  protected readonly batchLine = computed(() => {
    const b = this.batchRunner.batch();
    if (!b || this.sheet() === 'progress') return null;
    const n = this.batchRunner.status()?.total ?? b.cars.length;
    if (this.batchRunner.done()) {
      const found = this.batchRunner.status()?.newFines ?? 0;
      return `Busca de ${carsLabel(n)} concluída: ${foundText(found).toLowerCase()} · Ver`;
    }
    return `Buscando ${carsLabel(n)}: ${this.batchRunner.settledCount()} de ${n} prontos · Ver`;
  });

  /**
   * FEAT-0625 — carros ativos sem RENAVAM (contagem e ids do FEAT-0624). Sem carros nessa
   * situação, ou sem o campo no ar, o link não aparece.
   */
  protected readonly missingRenavam = computed(() => {
    const miss = missingRenavam(this.settings());
    if (!miss || miss.count <= 0) return null;
    const title = miss.count === 1 ? '1 carro sem RENAVAM' : `${miss.count} carros sem RENAVAM`;
    return { title, ids: miss.ids };
  });

  constructor() {
    this.settingsService
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.settings.set(s);
          if (this.canEdit() && this.route?.snapshot.queryParamMap.get('limite') === ADVANCED_QUERY.limite) {
            this.openFrequency(true);
          }
        },
        error: () => this.settings.set(null),
      });
    this.loadUsage();
    // A busca segue depois de a folha fechar: o fim dela relê o gasto do mês.
    this.runner.settled.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.loadUsage());
    this.batchRunner.finished.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.loadUsage();
      this.searched.emit();
      // O fim avisa pelo sino (multa achada vira notificação no servidor): relê o contador já,
      // sem esperar o próximo poll. Sem toast.
      this.feed.refreshUnreadCount().subscribe({ error: () => void 0 });
    });
  }

  /** Com um lote em andamento, "Buscar agora" mostra o lote em vez de abrir outro. */
  protected openLookupNow(): void {
    if (this.batchRunner.running()) {
      this.sheet.set('progress');
      return;
    }
    this.blocked.set(new Map());
    this.preselected.set([]);
    this.sheet.set('pick');
  }

  /** Lote terminado e visto: some do cartão e da sessão. Em voo ou com erro, a linha fica. */
  protected onProgressClosed(): void {
    if (this.batchRunner.done()) this.batchRunner.clear();
    this.onSheetClosed();
  }

  /** O servidor recusou alguns carros: a escolha volta com eles apagados e o resto marcado. */
  protected onBlocked(vehicles: ReadonlyMap<string, string>): void {
    this.blocked.set(vehicles);
    this.preselected.set(this.cars().filter((c) => !vehicles.has(c.id)).map((c) => c.id));
    this.pending.set('pick');
  }

  protected onPicked(cars: readonly PickedCar[]): void {
    this.cars.set(cars);
    this.pending.set('confirm');
  }

  /** Com um carro só, completar abre direto a edição dele (canvas, prancha 15). */
  protected completeRenavam(ids: readonly string[]): void {
    if (ids.length === 1) {
      void this.router.navigate(['/veiculos', ids[0], 'editar']);
      return;
    }
    this.sheet.set('renavam');
  }

  protected openFrequency(advanced: boolean): void {
    this.startAdvanced.set(advanced);
    this.sheet.set('frequency');
  }

  protected onSheetClosed(): void {
    const next = this.pending();
    this.pending.set(null);
    this.sheet.set(null);
    if (next === 'usage') this.sheet.set('usage');
    else if (next === 'advanced') this.openFrequency(true);
    else if (next) this.sheet.set(next);
  }

  protected onSaved(next: FineLookupSettings): void {
    // A folha fecha sozinha, com a animação; `closed` desliga a folha. O limite novo vale
    // para o gasto do mês: relê o uso.
    this.settings.set(next);
    this.toasts.success('Busca de multas atualizada.');
    this.loadUsage();
  }

  protected loadUsage(): void {
    this.lookupService
      .usage()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (u) => this.usage.set(u), error: () => this.usage.set(null) });
  }
}
