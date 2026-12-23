import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../../components/core/icon/icon';
import { Initials } from '../../../../components/core/initials/initials';
import { KvList } from '../../../../components/core/kv-list/kv-list';
import { ListRow } from '../../../../components/core/list-group/list-group';
import { PageCard } from '../../../../components/core/page-card/page-card';
import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import {
  VehicleThumb,
  VehicleThumbSource,
} from '../../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { PersonNamePipe } from '../../../../pipes/person-name.pipe';
import { UiNext } from '../../../../services/ui-next.service';
import {
  RentalResponseDto,
  caucaoRefundMethodLabel,
  rentalStatusInfo,
} from '../../../../types/rental.types';
import { formatCurrency, formatDate } from '../../rental-format';

/**
 * "Identificação" of the rental detail: the vehicle, the driver, the status and, once the rental
 * is over, how it ended. In the new look the vehicle and the driver open their own pages.
 */
@Component({
  selector: 'app-rental-identity-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Icon,
    Initials,
    KvList,
    ListRow,
    PageCard,
    PersonNamePipe,
    RouterLink,
    StatusChip,
    VehicleThumb,
  ],
  host: { class: 'block next:h-full' },
  templateUrl: './rental-identity-card.html',
})
export class RentalIdentityCard {
  readonly rental = input.required<RentalResponseDto>();
  readonly plate = input.required<string>();
  readonly vehicleLabel = input('');
  readonly driverName = input('—');
  readonly vehicle = input<VehicleThumbSource>({});
  readonly isDriver = input(false);
  /** The automatic refund of the deposit was not confirmed by Asaas. */
  readonly refundPending = input(false);

  protected readonly next = inject(UiNext).on;
  protected readonly formatCurrency = formatCurrency;

  protected readonly statusInfo = computed(() => rentalStatusInfo(this.rental().status));
  protected readonly isTerminal = computed(() => {
    const s = this.rental().status;
    return s === 'COMPLETED' || s === 'CANCELED';
  });
  protected readonly endDateLabel = computed(() => {
    const r = this.rental();
    if (r.status === 'COMPLETED') return formatDate(r.completedAt);
    if (r.status === 'CANCELED') return formatDate(r.canceledAt);
    return '—';
  });
  protected readonly refundMethodLabel = computed(() => {
    const method = this.rental().caucaoRefundMethod;
    return method ? caucaoRefundMethodLabel(method) : '—';
  });
  /** New look: how the deposit ended, in one sentence. */
  protected readonly depositEnd = computed<string>(() => {
    const r = this.rental();
    if (r.caucaoRefundMethod === 'NONE') return 'Retida pelo locador';
    if (this.refundPending()) return 'Estorno não confirmado pelo Asaas';
    if (r.caucaoRefundedAmount != null && r.caucaoRefundedAmount > 0) {
      return `${formatCurrency(r.caucaoRefundedAmount)}, ${this.refundMethodLabel()}`;
    }
    return '—';
  });
}
