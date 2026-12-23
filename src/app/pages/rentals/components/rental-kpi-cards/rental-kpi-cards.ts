import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { PaintedCard } from '../../../../components/core/painted-card/painted-card';
import { SummaryGrid } from '../../../../components/core/summary-grid/summary-grid';
import { KpiCard } from '../../../../components/kpi-card/kpi-card';
import { UiNext } from '../../../../services/ui-next.service';
import { RentalBillingFrequency, RentalChargeDto } from '../../../../types/rental.types';
import { brDayMonth, periodWord, periodWordPlural } from '../../charges-flex/charges-flex';
import { formatCurrency, formatDate } from '../../rental-format';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * The numbers of the rental: received, still to receive, the next one and the progress. The page
 * owns the sums (they are the same that feed its lists); this only shows them.
 */
@Component({
  selector: 'app-rental-kpi-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiCard, PaintedCard, SummaryGrid],
  host: { class: 'block' },
  templateUrl: './rental-kpi-cards.html',
})
export class RentalKpiCards {
  readonly paidCents = input.required<number>();
  readonly remainingCents = input.required<number>();
  readonly nextCharge = input<RentalChargeDto | null>(null);
  readonly paidCount = input.required<number>();
  readonly totalCount = input.required<number>();
  readonly progressPct = input.required<number>();
  readonly renegotiatedCents = input(0);
  readonly renegotiatedCaption = input('');
  readonly chargesFlex = input(false);
  readonly frequency = input<RentalBillingFrequency | null>(null);
  /** The rental is running: only then the next payment is the painted card. */
  readonly active = input(false);
  readonly today = input('');

  protected readonly next = inject(UiNext).on;
  protected readonly formatCurrency = formatCurrency;
  protected readonly formatDate = formatDate;

  protected readonly remainingCaption = computed(() => {
    // A canceled rental keeps unpaid periods that nobody will receive: zero has no weeks next to it.
    if (this.remainingCents() <= 0) return 'Nada em aberto';
    const left = this.totalCount() - this.paidCount();
    if (left <= 0) return null;
    const freq = this.frequency();
    return `${left} ${left === 1 ? periodWord(freq).toLowerCase() : periodWordPlural(freq)}`;
  });
  protected readonly nextAmount = computed(() => this.nextCharge()?.amount ?? null);
  protected readonly nextCaption = computed(() => {
    const charge = this.nextCharge();
    if (!charge) return 'Nada em aberto';
    if (!charge.dueDate) return 'Sem vencimento';
    const late = charge.dueDate < this.today();
    return `${late ? 'Venceu' : 'Vence'} em ${brDayMonth(charge.dueDate)}`;
  });
  /** The little calendar page of the card: the day and the month of the next payment. */
  protected readonly nextDay = computed(() => {
    const iso = this.nextCharge()?.dueDate;
    return iso ? { day: iso.slice(8, 10), month: MONTHS[Number(iso.slice(5, 7)) - 1] ?? '' } : null;
  });
}
