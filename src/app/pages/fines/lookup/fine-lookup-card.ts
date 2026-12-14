import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ListChevron, ListRow } from '../../../components/core/list-group/list-group';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { missingRenavam } from '../../../types/fine-lookup-pending-fields';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { ADVANCED_QUERY, LOOKUP_SOURCE_NOTE, planHint, planTitle } from './fine-lookup-copy';
import { FineLookupRenavamSheet } from './fine-lookup-renavam-sheet';
import { FineLookupSheet } from './fine-lookup-sheet';
import { companyLastLine, monthName, spendDetail, spendState } from './fine-lookup-usage-copy';
import { FineLookupUsageSheet } from './fine-lookup-usage-sheet';

/**
 * FEAT-0617 — cartão "Busca de multas" da página Multas (canvas "Multas automáticas", Fase 2,
 * pranchas 10, 13 e 17): três linhas e nenhum campo. (1) o plano; (2) última conferência e a
 * próxima, mais "<n> carros sem RENAVAM" com Completar quando falta (FEAT-0625); (3) "Quer
 * buscar mais vezes?" (só o dono), que abre a folha de frequência. O gasto
 * do "Buscar agora" só aparece quando houver gasto no mês, em reais, com a cor só no chip.
 *
 * Leitura de configuração que falha (ou papel sem acesso) esconde o cartão: a lista segue. O
 * uso que falha só tira as linhas que dependem dele. `lookupEnabled` desligada (chave da
 * plataforma) também esconde o cartão para todos.
 */
@Component({
  selector: 'app-fine-lookup-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageCard,
    StatusChip,
    ListRow,
    ListChevron,
    FineLookupSheet,
    FineLookupUsageSheet,
    FineLookupRenavamSheet,
  ],
  host: { class: 'block empty:hidden' },
  styles: `
    [appListRow] .t small { font-size: 14px; }
  `,
  template: `
    @if (visible(); as s) {
      <app-page-card title="Busca de multas" data-fine-lookup-card>
        <div cardActions>
          <app-status-chip tone="green" data-lookup-state>Ligada</app-status-chip>
        </div>

        <div class="pb-2">
          <div appListRow data-lookup-plan>
            <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg></span>
            <span class="t">
              <b>{{ planTitle() }}</b>
              <small>{{ planHint() }}</small>
            </span>
          </div>

          @if (lastLine(); as line) {
            <div appListRow data-lookup-last>
              <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></span>
              <span class="t">
                <b>{{ line.title }}</b>
                <small>{{ line.detail }}</small>
              </span>
            </div>
          }

          @if (missingRenavam(); as miss) {
            <div appListRow data-lookup-renavam>
              <span class="tile alert" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg></span>
              <span class="t">
                <b>{{ miss.title }}</b>
                <small>Não são conferidos na busca</small>
              </span>
              @if (miss.ids.length > 0) {
                <button
                  type="button"
                  data-lookup-renavam-complete
                  [attr.aria-haspopup]="miss.ids.length === 1 ? null : 'dialog'"
                  class="flex-none min-h-[44px] px-3.5 rounded-xl border border-edge text-sm font-semibold text-fg-soft
                         hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                  (click)="completeRenavam(miss.ids)"
                >Completar</button>
              }
            </div>
          }

          @if (canEdit()) {
            <button appListRow type="button" data-lookup-frequency aria-haspopup="dialog" (click)="openFrequency(false)">
              <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
              <span class="t">
                <b>Quer buscar mais vezes?</b>
                <small>Quinzenal ou semanal, com o total do mês</small>
              </span>
              <app-list-chevron />
            </button>
          }

          @if (spend(); as sp) {
            <button appListRow type="button" data-lookup-spend aria-haspopup="dialog" (click)="sheet.set('usage')">
              <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg></span>
              <span class="t">
                <b>{{ sp.title }}</b>
                <small>{{ sp.detail }}</small>
              </span>
              @if (sp.state === 'near') {
                <app-status-chip size="sm" tone="amber" data-spend-chip>Perto do limite</app-status-chip>
              } @else if (sp.state === 'reached') {
                <app-status-chip size="sm" tone="red" data-spend-chip>Limite atingido</app-status-chip>
              }
              <app-list-chevron />
            </button>
          }

          <p class="px-4 pt-2 pb-2 text-sm text-fg-subtle">{{ sourceNote }}</p>
        </div>
      </app-page-card>

      @switch (sheet()) {
        @case ('frequency') {
          <app-fine-lookup-sheet
            [settings]="s"
            [startAdvanced]="startAdvanced()"
            (saved)="onSaved($event)"
            (refreshed)="settings.set($event)"
            (closed)="sheet.set(null)"
          />
        }
        @case ('renavam') {
          @if (missingRenavam(); as miss) {
            <app-fine-lookup-renavam-sheet [vehicleIds]="miss.ids" (closed)="sheet.set(null)" />
          }
        }
        @case ('usage') {
          @if (usage(); as u) {
            <app-fine-lookup-usage-sheet
              [usage]="u"
              [isOwner]="canEdit()"
              (changeCapRequested)="pendingAdvanced.set(true)"
              (closed)="onUsageClosed()"
            />
          }
        }
      }
    }
  `,
})
export class FineLookupCard {
  private readonly settingsService = inject(FineLookupSettingsService);
  private readonly lookupService = inject(FineLookupService);
  private readonly session = inject(SessionService);
  private readonly toasts = inject(NotificationService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly settings = signal<FineLookupSettings | null>(null);
  protected readonly usage = signal<FineLookupUsage | null>(null);
  protected readonly sheet = signal<'frequency' | 'usage' | 'renavam' | null>(null);
  protected readonly startAdvanced = signal(false);
  /** "Mudar o limite" pediu a folha de frequência: abre quando a de uso terminar de fechar. */
  protected readonly pendingAdvanced = signal(false);

  /** Só o dono grava (o backend devolve 403 aos outros); o gerente lê. */
  protected readonly canEdit = signal(this.session.getCompanyRoleFromToken() === 'OWNER');

  /** O cartão só existe com a busca ligada na plataforma. */
  protected readonly visible = computed(() => {
    const s = this.settings();
    return s && s.lookupEnabled ? s : null;
  });

  protected readonly planTitle = computed(() => {
    const s = this.settings();
    return s ? planTitle(s) : '';
  });
  protected readonly planHint = computed(() => {
    const s = this.settings();
    return s ? planHint(s) : '';
  });

  protected readonly lastLine = computed(() => {
    const u = this.usage();
    return u ? companyLastLine(u) : null;
  });

  /** Só com gasto no mês (prancha 10): "Gasto com buscas em dezembro". */
  protected readonly spend = computed(() => {
    const u = this.usage();
    if (!u || u.manualSpentCents <= 0) return null;
    return {
      title: `Gasto com buscas em ${monthName(u.month)}`,
      detail: spendDetail(u),
      state: spendState(u),
    };
  });

  /**
   * FEAT-0625 — carros ativos sem RENAVAM (contagem e ids do FEAT-0624). Sem carros nessa
   * situação, ou sem o campo no ar, a linha não aparece.
   */
  protected readonly missingRenavam = computed(() => {
    const miss = missingRenavam(this.settings());
    if (!miss || miss.count <= 0) return null;
    const title = miss.count === 1 ? '1 carro sem RENAVAM' : `${miss.count} carros sem RENAVAM`;
    return { title, ids: miss.ids };
  });

  protected readonly sourceNote = LOOKUP_SOURCE_NOTE;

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
    this.lookupService
      .usage()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (u) => this.usage.set(u), error: () => this.usage.set(null) });
  }

  /** Com um carro só, Completar abre direto a edição dele (canvas, prancha 15). */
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

  protected onUsageClosed(): void {
    const next = this.pendingAdvanced();
    this.pendingAdvanced.set(false);
    this.sheet.set(null);
    if (next) this.openFrequency(true);
  }

  protected onSaved(next: FineLookupSettings): void {
    // A folha fecha sozinha, com a animação; `closed` desliga a folha. O limite novo vale
    // para o gasto do mês: relê o uso.
    this.settings.set(next);
    this.toasts.success('Busca de multas atualizada.');
    this.lookupService
      .usage()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (u) => this.usage.set(u), error: () => undefined });
  }
}
