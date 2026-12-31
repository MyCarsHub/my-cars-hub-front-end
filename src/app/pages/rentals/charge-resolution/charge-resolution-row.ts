import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Icon } from '../../../components/core/icon/icon';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import type { RentalChargeDto } from '../../../types/rental.types';
import { resolutionNote, undoWords } from './charge-resolution';

/** "Resolver parcela" and the undo of the answer, in the 3 dots of the charge. */
@Component({
  selector: 'app-charge-resolution-items',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DataListMenuItem, Icon],
  host: { class: 'contents' },
  template: `
    @if (charge().canResolve) {
      <button type="button" dataListMenuItem data-testid="charge-menu-resolve" (click)="resolve.emit()">
        <app-icon name="list-checks" [size]="24" /> Resolver parcela
      </button>
    }
    @if (undo(); as label) {
      <button type="button" dataListMenuItem data-testid="charge-menu-undo-resolution" (click)="undone.emit()">
        <app-icon name="undo" [size]="24" /> {{ label }}
      </button>
    }
  `,
})
export class ChargeResolutionItems {
  readonly charge = input.required<RentalChargeDto>();
  readonly resolve = output<void>();
  readonly undone = output<void>();

  protected readonly undo = computed(() =>
    this.charge().resolution?.canUndo ? (undoWords(this.charge(), '')?.item ?? null) : null,
  );
}

/** Under the row of a resolved charge: why, who and when. */
@Component({
  selector: 'app-charge-resolution-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block empty:hidden', 'data-testid': 'charge-resolution-note' },
  template: `
    @if (note(); as n) {
      <p class="text-sm text-pretty text-fg-body wrap-anywhere">{{ n.why }}</p>
      @if (n.who) {
        <p class="text-sm text-fg-muted tabular-nums">{{ n.who }}</p>
      }
    }
  `,
})
export class ChargeResolutionNote {
  readonly charge = input.required<RentalChargeDto>();
  readonly today = input.required<string>();
  protected readonly note = computed(() => resolutionNote(this.charge(), this.today()));
}
