import { ChangeDetectionStrategy, Component, computed, inject, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListChevron, ListRow } from '../../../components/core/list-group/list-group';
import { AccessService } from '../../../services/access.service';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { brlFromCents } from '../../../utils/fine-display';
import { billedLookups, lastCheckRow, lookupsText, monthName, renewsOn } from './fine-lookup-usage-copy';

/**
 * FEAT-0617 — folha "Buscas de <mês>" (canvas Fase 2, pranchas 10 e 14): o gasto do mês com
 * "Buscar agora", o limite, quando renova e o caminho até a Assinatura, onde a cobrança
 * aparece item por item. O dono muda o limite ("Mudar o limite" abre a folha de frequência
 * com o foco no limite); o gerente lê que só o dono muda.
 */
@Component({
  selector: 'app-fine-lookup-usage-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, KvList, ListRow, ListChevron, RouterLink],
  styles: `
    [appListRow] .t small { font-size: 14px; }
    [appKvList] dt small { display: block; font-size: 14px; color: var(--color-fg-subtle); margin-top: 2px; }
  `,
  template: `
    <app-bottom-sheet
      #sheetRef
      [title]="title()"
      subtitle="Só as buscas feitas com Buscar agora. A busca do seu plano não entra aqui."
      (closed)="closed.emit()"
    >
      <dl appKvList flush data-usage-list>
        @if (lastCheck(); as last) {
          <div data-usage-last>
            <dt>Última conferência<small>{{ last.detail }}</small></dt>
            <dd>{{ last.value }}</dd>
          </div>
        }
        <div>
          <dt>Gasto até agora<small>{{ spentDetail() }}</small></dt>
          <dd data-usage-spent>{{ spent() }}</dd>
        </div>
        <div>
          <dt>Limite de gasto por mês</dt>
          <dd data-usage-cap>{{ cap() }}</dd>
        </div>
        <div>
          <dt>O limite renova em</dt>
          <dd>{{ renews() }}</dd>
        </div>
      </dl>
      <p class="text-sm text-fg-muted mt-2">O gasto entra na próxima fatura da assinatura.</p>

      <div class="-mx-5 lg:-mx-6 mt-2">
        @if (!team()) {
        <a appListRow routerLink="/billing" data-usage-billing>
          <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h6"/></svg></span>
          <span class="t">
            <b>Ver na Assinatura</b>
            <small>Tudo o que você paga, item por item</small>
          </span>
          <app-list-chevron />
        </a>
        }
        @if (isOwner()) {
          <button appListRow type="button" data-usage-change-cap aria-haspopup="dialog" (click)="changeCap()">
            <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg></span>
            <span class="t">
              <b>Mudar o limite</b>
              <small>Em Configurar a busca de multas</small>
            </span>
            <app-list-chevron />
          </button>
        } @else {
          <div appListRow data-usage-owner-only>
            <span class="tile" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg></span>
            <span class="t">
              <b>Limite de gasto</b>
              <small>Só o dono da conta muda o limite</small>
            </span>
          </div>
        }
      </div>
    </app-bottom-sheet>
  `,
})
export class FineLookupUsageSheet {
  readonly usage = input.required<FineLookupUsage>();
  readonly isOwner = input(false);
  readonly closed = output<void>();
  /** "Mudar o limite": quem usa fecha esta folha e abre "Configurar" com o foco no limite. */
  readonly changeCapRequested = output<void>();

  private readonly sheet = viewChild.required<BottomSheet>('sheetRef');
  /** A Assinatura não abre para a equipe. */
  private readonly access = inject(AccessService);
  protected readonly team = computed(() => this.access.isTeam());

  protected readonly title = computed(() => `Buscas de ${monthName(this.usage().month)}`);
  protected readonly spent = computed(() => brlFromCents(this.usage().manualSpentCents));
  protected readonly cap = computed(() => brlFromCents(this.usage().manualCapCents));
  protected readonly renews = computed(() => renewsOn(this.usage().month));
  /** FEAT-0652: a folha é também a leitura do gerente, então leva a última conferência. */
  protected readonly lastCheck = computed(() => lastCheckRow(this.usage()));
  protected readonly spentDetail = computed(() => {
    const u = this.usage();
    return `${lookupsText(billedLookups(u))} de ${brlFromCents(u.manualUnitPriceCents)} por veículo`;
  });

  protected changeCap(): void {
    this.changeCapRequested.emit();
    this.sheet().requestClose();
  }
}
