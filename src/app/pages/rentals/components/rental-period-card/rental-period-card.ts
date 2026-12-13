import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PageCard } from '../../../../components/core/page-card/page-card';
import { RentalResponseDto } from '../../../../types/rental.types';
import { minimumTermLabel, renewalsLabel } from '../../renewal/renewal';

/**
 * Card "Período" do detalhe do aluguel: início, fim, tempo mínimo, renovações e o total
 * em dias. Saiu do `rental-detail` (FEAT-0596) para o arquivo, que passa do teto de
 * tamanho, abrir espaço para "Multas do período" sem crescer.
 */
@Component({
  selector: 'app-rental-period-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PageCard],
  host: { class: 'block' },
  template: `
    <app-page-card title="Período">
      <div class="p-4 sm:p-6 space-y-2">
        <div class="flex items-baseline justify-between">
          <span class="text-xs uppercase tracking-wide text-fg-faint font-semibold">Início</span>
          <span class="tabular-nums text-fg-body">{{ formatDate(rental().startDate) }}</span>
        </div>
        <div class="flex items-baseline justify-between">
          <span class="text-xs uppercase tracking-wide text-fg-faint font-semibold">Fim</span>
          <span class="tabular-nums text-fg-body">{{ formatDate(rental().endDate) }}</span>
        </div>
        @if (minimumTermText(); as m) {
          <div class="flex items-baseline justify-between" data-testid="period-minimum">
            <span class="text-xs uppercase tracking-wide text-fg-faint font-semibold">Tempo mínimo</span>
            <span class="tabular-nums text-fg-body">{{ m }}</span>
          </div>
        }
        @if (renewalsText(); as n) {
          <div class="flex items-baseline justify-between" data-testid="period-renewals">
            <span class="text-xs uppercase tracking-wide text-fg-faint font-semibold">Renovações</span>
            <span class="tabular-nums text-fg-body">{{ n }}</span>
          </div>
        }
        <div class="flex items-baseline justify-between pt-2 border-t border-edge-soft">
          <span class="text-xs uppercase tracking-wide text-fg-faint font-semibold">Total</span>
          <span class="text-lg font-semibold text-fg tabular-nums">
            {{ totalDays() }} dia(s)
          </span>
        </div>
      </div>
    </app-page-card>
  `,
})
export class RentalPeriodCard {
  readonly rental = input.required<RentalResponseDto>();
  /** Flag "cobranças flexíveis": sem ela não há tempo mínimo nem renovações. */
  readonly chargesFlex = input(false);

  protected readonly totalDays = computed(() => {
    const r = this.rental();
    const s = new Date(r.startDate + 'T00:00:00').getTime();
    const e = new Date(r.endDate + 'T00:00:00').getTime();
    const diff = Math.round((e - s) / 86_400_000);
    return diff > 0 ? diff : 1;
  });

  /** "Tempo mínimo" (só aluguel criado com "Fica pelo menos até"). */
  protected readonly minimumTermText = computed(() => {
    const r = this.rental();
    return this.chargesFlex() ? minimumTermLabel(r.minimumTermDays, r.billingFrequency) : null;
  });

  /** "Renovações": aluguel ativo (renovável) ou que já foi renovado. */
  protected readonly renewalsText = computed(() => {
    const r = this.rental();
    if (!this.chargesFlex()) return null;
    const count = r.renewalCount ?? 0;
    return r.status === 'ACTIVE' || count > 0 ? renewalsLabel(count) : null;
  });

  protected formatDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('pt-BR');
  }
}
