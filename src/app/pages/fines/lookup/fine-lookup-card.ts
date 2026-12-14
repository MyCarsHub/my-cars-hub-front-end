import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { FineLookupService } from '../../../services/fine-lookup.service';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { missingRenavam } from '../../../types/fine-lookup-pending-fields';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { ADVANCED_QUERY, planTitle } from './fine-lookup-copy';
import { FineLookupRenavamSheet } from './fine-lookup-renavam-sheet';
import { FineLookupRowCard, LOOKUP_OUTLINE_BUTTON, LOOKUP_TEXT_LINK } from './fine-lookup-row-card';
import { FineLookupSheet } from './fine-lookup-sheet';
import { FineLookupUsageSheet } from './fine-lookup-usage-sheet';
import { companySummaryLine } from './fine-lookup-usage-copy';

/**
 * FEAT-0652 — cartão "Busca de multas" no padrão de Vistorias (canvas "Padrão Vistorias
 * (14/12)", `MultVistCelular`/`MultVistComputador`): o cartão de linha neutro com o chip
 * "Ativa", UMA linha de resumo ("Mensal, em todos os carros com RENAVAM · Próxima: 02/01"),
 * o link "<n> carros sem RENAVAM: completar" quando falta, e um botão outline "Editar" que
 * abre a folha de frequência (FEAT-0617), onde moram a última conferência, o gasto do mês,
 * Avançado e a nota de origem; "Ver buscas do mês" leva à folha de uso, só leitura. O gerente
 * troca "Editar" por "Ver", que abre essa mesma folha de uso.
 *
 * Decisão do dono (14/12): com a busca desligada na plataforma o cartão some, como antes;
 * não existe estado "Desligada". Leitura de configuração que falha também esconde o cartão.
 */
@Component({
  selector: 'app-fine-lookup-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FineLookupRowCard, FineLookupSheet, FineLookupRenavamSheet, FineLookupUsageSheet],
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

        @if (canEdit()) {
          <button
            cardAction
            type="button"
            data-lookup-frequency
            aria-haspopup="dialog"
            aria-label="Editar busca de multas"
            [class]="outlineButton"
            (click)="openFrequency(false)"
          >Editar</button>
        } @else if (usage()) {
          <button
            cardAction
            type="button"
            data-lookup-view
            aria-haspopup="dialog"
            aria-label="Ver busca de multas"
            [class]="outlineButton"
            (click)="sheet.set('usage')"
          >Ver</button>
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
  private readonly session = inject(SessionService);
  private readonly toasts = inject(NotificationService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly outlineButton = LOOKUP_OUTLINE_BUTTON;
  protected readonly textLink = LOOKUP_TEXT_LINK;

  protected readonly settings = signal<FineLookupSettings | null>(null);
  protected readonly usage = signal<FineLookupUsage | null>(null);
  protected readonly sheet = signal<'frequency' | 'usage' | 'renavam' | null>(null);
  protected readonly startAdvanced = signal(false);
  /** A folha que abre quando a atual terminar de fechar (uso ↔ frequência com Avançado). */
  protected readonly pending = signal<'usage' | 'advanced' | null>(null);

  /** Só o dono grava (o backend devolve 403 aos outros); o gerente lê. */
  protected readonly canEdit = signal(this.session.getCompanyRoleFromToken() === 'OWNER');

  /** O cartão só existe com a busca ligada na plataforma. */
  protected readonly visible = computed(() => {
    const s = this.settings();
    return s && s.lookupEnabled ? s : null;
  });

  protected readonly summary = computed(() => {
    const s = this.settings();
    return s ? companySummaryLine(planTitle(s), this.usage()) : '';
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
  }

  protected onSaved(next: FineLookupSettings): void {
    // A folha fecha sozinha, com a animação; `closed` desliga a folha. O limite novo vale
    // para o gasto do mês: relê o uso.
    this.settings.set(next);
    this.toasts.success('Busca de multas atualizada.');
    this.loadUsage();
  }

  private loadUsage(): void {
    this.lookupService
      .usage()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (u) => this.usage.set(u), error: () => this.usage.set(null) });
  }
}
