import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { LoadFailed } from '../../../../components/core/load-failed/load-failed';
import { PageCard } from '../../../../components/core/page-card/page-card';
import { TrackStep } from '../../../../components/core/track-step/track-step';
import { PersonNamePipe } from '../../../../pipes/person-name.pipe';
import { UiNext } from '../../../../services/ui-next.service';
import { RentalStatus, RentalStatusHistoryDto } from '../../../../types/rental.types';
import { RENTAL_STATUS_META, StatusMeta } from '../../../../utils/status-maps';
import { formatDateTime, momentLabel } from '../../rental-format';

/** An entry with no status of its own. */
const CREATED: StatusMeta = {
  label: 'Criado',
  chip: 'bg-chip-neutral text-fg-soft',
  color: 'var(--color-fg-muted)',
};

/** "Histórico de status" of the rental: what changed, when and by whom. */
@Component({
  selector: 'app-rental-history-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LoadFailed, NgTemplateOutlet, PageCard, PersonNamePipe, TrackStep],
  host: { class: 'block' },
  templateUrl: './rental-history-card.html',
})
export class RentalHistoryCard {
  readonly history = input.required<readonly RentalStatusHistoryDto[]>();
  readonly loading = input(false);
  /** The read failed: an empty history would be a lie. */
  readonly failed = input(false);
  readonly retry = output<void>();

  protected readonly next = inject(UiNext).on;
  protected readonly formatDateTime = formatDateTime;
  protected readonly momentLabel = momentLabel;

  protected statusMeta(status: RentalStatus | null | undefined): StatusMeta {
    return status ? RENTAL_STATUS_META[status] : CREATED;
  }
}
