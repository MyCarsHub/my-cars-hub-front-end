import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { KvList } from '../../../../components/core/kv-list/kv-list';
import { PageCard } from '../../../../components/core/page-card/page-card';
import { UiNext } from '../../../../services/ui-next.service';
import { RentalResponseDto } from '../../../../types/rental.types';
import { minimumTermLabel, renewalsLabel } from '../../renewal/renewal';
import { formatDate, momentLabel } from '../../rental-format';
import { rentalPeriod } from './rental-period';

/**
 * Card "Período" do detalhe do aluguel: início, fim, tempo mínimo, renovações e o total
 * em dias. Saiu do `rental-detail` (FEAT-0596) para o arquivo, que passa do teto de
 * tamanho, abrir espaço para "Multas do período" sem crescer.
 */
@Component({
  selector: 'app-rental-period-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KvList, PageCard],
  host: { class: 'block next:h-full' },
  template: `
    @if (next()) {
      <app-page-card title="Período" [fill]="true">
        <div class="p-4 sm:p-6">
          <div class="flex items-start justify-between gap-4 text-sm text-fg-muted">
            <p>
              Início
              <span class="mt-0.5 block text-xl text-fg tabular-nums">{{ period().start }}</span>
            </p>
            <p class="text-right">
              Fim
              <span class="mt-0.5 block text-xl text-fg tabular-nums">{{ period().end }}</span>
            </p>
          </div>
          <div class="mt-4 h-2.5 overflow-hidden rounded-full bg-surface-strong" aria-hidden="true">
            <div class="h-full rounded-full bg-brand-blue" [style.width.%]="period().pct"></div>
          </div>
          <p class="mt-2.5 text-sm text-fg-body tabular-nums" data-testid="period-caption">
            {{ period().caption }}
          </p>
          <dl appKvList flush dense class="next:pt-3! next:pb-0!">
            @if (pickup(); as p) {
              <div data-testid="period-pickup">
                <dt>Retirada</dt>
                <dd>{{ p }}</dd>
              </div>
            }
            @if (minimumTermText(); as m) {
              <div data-testid="period-minimum">
                <dt>Tempo mínimo</dt>
                <dd>{{ m }}</dd>
              </div>
            }
            @if (renewalsText(); as n) {
              <div data-testid="period-renewals">
                <dt>Renovações</dt>
                <dd>{{ n }}</dd>
              </div>
            }
            <div>
              <dt>Total</dt>
              <dd>{{ period().totalDays }} {{ period().totalDays === 1 ? 'dia' : 'dias' }}</dd>
            </div>
          </dl>
        </div>
      </app-page-card>
    } @else {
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
    }
  `,
})
export class RentalPeriodCard {
  readonly rental = input.required<RentalResponseDto>();
  /** Flag "cobranças flexíveis": sem ela não há tempo mínimo nem renovações. */
  readonly chargesFlex = input(false);
  /** The page's own "today" (business day): what is gone and what is left count from it. */
  readonly today = input('');

  protected readonly next = inject(UiNext).on;
  protected readonly period = computed(() => rentalPeriod(this.rental(), this.today()));
  protected readonly pickup = computed(() => {
    const r = this.rental();
    return r.status === 'RESERVED' && r.pickupDate ? momentLabel(r.pickupDate) : null;
  });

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

  protected readonly formatDate = formatDate;
}
