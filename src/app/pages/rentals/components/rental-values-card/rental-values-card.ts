import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { KvList } from '../../../../components/core/kv-list/kv-list';
import { PageCard } from '../../../../components/core/page-card/page-card';
import { splitFigure } from '../../../../components/kpi-card/kpi-figure';
import { KpiFigureText } from '../../../../components/kpi-card/kpi-figure-text';
import { UiNext } from '../../../../services/ui-next.service';
import {
  RentalResponseDto,
  billingFrequencyLabel,
  rentalRateLabel,
} from '../../../../types/rental.types';
import { formatCurrency } from '../../rental-format';

/** "Valores" of the rental detail: what is charged, how often, the deposit and the total. */
@Component({
  selector: 'app-rental-values-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KpiFigureText, KvList, PageCard],
  host: { class: 'block next:h-full' },
  templateUrl: './rental-values-card.html',
})
export class RentalValuesCard {
  readonly rental = input.required<RentalResponseDto>();
  /** N10 — how much of the deposit became part of an agreement. */
  readonly inAgreementCents = input(0);
  /** V170 — the Asaas account the rental charges in; null when the company has only one. */
  readonly account = input<{ value: string; note: string | null } | null>(null);

  protected readonly next = inject(UiNext).on;
  protected readonly formatCurrency = formatCurrency;
  protected readonly billingFrequencyLabel = billingFrequencyLabel;
  protected readonly rateLabel = rentalRateLabel;
  protected readonly total = computed(() => formatCurrency(this.rental().totalAmount));
  protected readonly totalFigure = computed(() => splitFigure(this.total()));
}
