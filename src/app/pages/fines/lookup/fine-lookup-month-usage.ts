import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { FineLookupUsage } from '../../../types/fine-lookup.types';
import { lastCheckRow, monthName, spendRow } from './fine-lookup-usage-copy';

/**
 * O uso do mês dentro de "Configurar a busca de multas" (canvas "Multas: redesenho (15/12)",
 * `MultRedConfigurar`): "Usado em dezembro · <gasto> de <limite>", a barra do gasto e uma
 * linha com as buscas. Mostra o que já foi gasto antes de mudar o limite. A última conferência
 * (FEAT-0652) fica numa linha embaixo.
 */
@Component({
  selector: 'app-fine-lookup-month-usage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChip],
  host: { class: 'block' },
  template: `
    <div class="flex flex-col gap-2 p-3.5 rounded-xl bg-canvas" data-lookup-spend>
      <div class="flex items-center justify-between gap-3">
        <span class="text-[15px] text-fg-muted">{{ title() }}</span>
        <b class="text-[15px] font-semibold text-fg tabular-nums">{{ spend().value }}</b>
      </div>
      <div
        class="h-1.5 rounded-full bg-surface-sunken next:bg-placeholder-fill overflow-hidden"
        role="meter"
        aria-valuemin="0"
        [attr.aria-valuemax]="usage().manualCapCents"
        [attr.aria-valuenow]="usage().manualSpentCents"
        [attr.aria-valuetext]="spend().value"
        [attr.aria-label]="title()"
      >
        <i class="block h-full rounded-full" [class]="barTone()" [style.width.%]="percent()"></i>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-[13px] text-fg-subtle">{{ spend().detail }}</span>
        @if (spend().state === 'near') {
          <app-status-chip size="sm" tone="amber" data-spend-chip>Perto do limite</app-status-chip>
        } @else if (spend().state === 'reached') {
          <app-status-chip size="sm" tone="red" data-spend-chip>Limite atingido</app-status-chip>
        }
      </div>
    </div>
    @if (last(); as l) {
      <p class="m-0 mt-2 text-[13px] text-fg-subtle" data-lookup-last>
        Última conferência {{ l.value }} · {{ l.detail }}
      </p>
    }
  `,
})
export class FineLookupMonthUsage {
  readonly usage = input.required<FineLookupUsage>();

  protected readonly spend = computed(() => spendRow(this.usage()));
  protected readonly last = computed(() => lastCheckRow(this.usage()));
  protected readonly title = computed(() => `Usado em ${monthName(this.usage().month)}`);
  protected readonly percent = computed(() => {
    const u = this.usage();
    return u.manualCapCents > 0 ? Math.min(100, Math.round((100 * u.manualSpentCents) / u.manualCapCents)) : 0;
  });
  protected readonly barTone = computed(() => {
    const state = this.spend().state;
    return state === 'reached' ? 'bg-red-600' : state === 'near' ? 'bg-amber-500' : 'bg-emerald-600';
  });
}
