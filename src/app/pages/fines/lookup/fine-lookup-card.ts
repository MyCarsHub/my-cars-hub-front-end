import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ListChevron, ListRow } from '../../../components/core/list-group/list-group';
import { PageCard } from '../../../components/core/page-card/page-card';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { FineLookupSettingsService } from '../../../services/fine-lookup-settings.service';
import { NotificationService } from '../../../services/notification.service';
import { SessionService } from '../../../services/session.service';
import { FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import {
  LOOKUP_SOURCE_NOTE,
  capSummary,
  frequencySummary,
} from './fine-lookup-copy';
import { FineLookupSheet } from './fine-lookup-sheet';

/**
 * FEAT-0597 — cartão "Consulta automática" no topo da página Multas (canvas "Multas
 * automáticas", pranchas 1 e 6). Frequência abre a folha de escolha (prancha 2) para o
 * dono; o gerente lê, sem a seta.
 *
 * O que o canvas mostra e o backend ainda não serve (última consulta, próxima data, uso do
 * teto no mês com a barra de 80%) fica de fora: a tela não inventa número. O teto aparece
 * como valor; o aviso de uso fica na folha, sem número.
 *
 * Leitura que falha (ou papel sem acesso) esconde o cartão: a lista de multas continua.
 *
 * `lookupEnabled` é a chave da PLATAFORMA (`app.fines-lookup.enabled`, igual para todas as
 * empresas). Desligada, o cartão não aparece para ninguém: o cliente não vê uma função que
 * ainda não está no ar (FEAT-0601 liga a chave).
 */
@Component({
  selector: 'app-fine-lookup-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard, StatusChip, ListRow, ListChevron, FineLookupSheet],
  host: { class: 'block' },
  template: `
    @if (visible(); as s) {
      <app-page-card title="Consulta automática" data-fine-lookup-card>
        <div cardActions>
          <app-status-chip tone="green" data-lookup-state>Ligada</app-status-chip>
        </div>

        <div class="pb-2">
          @if (canEdit()) {
            <button
              appListRow
              type="button"
              data-lookup-frequency
              aria-haspopup="dialog"
              (click)="sheetOpen.set(true)"
            >
              <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg></span>
              <span class="t">
                <b>Frequência</b>
                <small>{{ frequencyText() }}</small>
              </span>
              <app-list-chevron />
            </button>
          } @else {
            <div appListRow data-lookup-frequency>
              <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg></span>
              <span class="t">
                <b>Frequência</b>
                <small>{{ frequencyText() }}</small>
              </span>
            </div>
          }

          <div appListRow>
            <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>
            <span class="t">
              <b>Depois de cada devolução</b>
              <small>Mais uma consulta 30 dias depois, sem custo</small>
            </span>
          </div>

          <div appListRow data-lookup-cap>
            <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></span>
            <span class="t">
              <b>Teto de consultas avulsas</b>
              <small>{{ capText() }}</small>
            </span>
          </div>

          <p class="px-4 sm:px-6 pt-2 pb-2 text-[13px] text-fg-subtle">{{ sourceNote }}</p>
        </div>
      </app-page-card>

      @if (sheetOpen()) {
        <app-fine-lookup-sheet
          [settings]="s"
          (saved)="onSaved($event)"
          (refreshed)="settings.set($event)"
          (closed)="sheetOpen.set(false)"
        />
      }
    }
  `,
})
export class FineLookupCard {
  private readonly service = inject(FineLookupSettingsService);
  private readonly session = inject(SessionService);
  private readonly toasts = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly settings = signal<FineLookupSettings | null>(null);
  protected readonly sheetOpen = signal(false);

  /** Só o dono grava (o backend devolve 403 aos outros); o gerente lê. */
  protected readonly canEdit = signal(this.session.getCompanyRoleFromToken() === 'OWNER');

  /** O cartão só existe com a consulta ligada na plataforma. */
  protected readonly visible = computed(() => {
    const s = this.settings();
    return s && s.lookupEnabled ? s : null;
  });

  protected readonly frequencyText = computed(() => {
    const s = this.settings();
    return s ? frequencySummary(s) : '';
  });
  protected readonly capText = computed(() => {
    const s = this.settings();
    return s ? capSummary(s) : '';
  });

  protected readonly sourceNote = LOOKUP_SOURCE_NOTE;

  constructor() {
    this.service
      .get()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => this.settings.set(s),
        error: () => this.settings.set(null),
      });
  }

  protected onSaved(next: FineLookupSettings): void {
    // A folha fecha sozinha, com a animação; `closed` desliga `sheetOpen`.
    this.settings.set(next);
    this.toasts.success('Consulta automática atualizada.');
  }
}
