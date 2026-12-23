import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { ExternalNavigationService } from '../../../services/external-navigation.service';
import type { DriverCharge } from '../../../types/driver-charges.types';
import type { ChargeGroup } from './driver-rental-next.model';

/**
 * The driver's charges in the new look: what is late first, then the schedule. Paying is in the 3
 * dots. The content (the count and "Ver todas") closes the schedule, or stands alone without one.
 */
@Component({
  selector: 'app-driver-charge-groups',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, DataListMenuItem, ListGroup, ListRow, NgTemplateOutlet, StatusChip],
  host: { class: 'block' },
  template: `
    @for (group of groups(); track group.key) {
      <app-list-group [heading]="group.heading" [attr.data-charge-group]="group.key">
        <ul class="m-0 list-none p-0">
          @for (line of group.lines; track line.row.charge.id) {
            <li>
              <div appListRow data-charge-row [attr.data-overdue]="line.row.overdue || null">
                <span class="t">
                  <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <b data-charge-title>{{ line.title }}</b>
                    <app-status-chip size="sm" [colorClass]="line.row.chipClass">{{
                      line.row.chipLabel
                    }}</app-status-chip>
                  </span>
                  <small>{{ line.sub }}</small>
                </span>
                <span class="shrink-0 text-base text-fg tabular-nums" data-charge-amount>{{
                  line.row.amount
                }}</span>
                <span class="-mr-2 grid size-11 shrink-0 place-items-center">
                  @if (line.row.payable && !readOnly()) {
                    <app-actions-menu
                      [label]="'Ações: ' + line.title + ', ' + line.row.amount"
                      [heading]="line.title"
                      [subtitle]="line.row.amount"
                    >
                      <button
                        type="button"
                        dataListMenuItem
                        (click)="pay.emit(line.row.charge)"
                        data-pay
                      >
                        Pagar
                      </button>
                      <button
                        type="button"
                        dataListMenuItem
                        (click)="openInvoice(line.row.charge)"
                        data-row-invoice
                      >
                        Ver fatura
                      </button>
                    </app-actions-menu>
                  }
                </span>
              </div>
            </li>
          }
        </ul>
        @if (group.key === 'schedule') {
          <ng-container [ngTemplateOutlet]="foot" />
        }
      </app-list-group>
    }
    @if (!hasSchedule()) {
      <app-list-group heading="Todas as cobranças" data-charge-foot>
        <ng-container [ngTemplateOutlet]="foot" />
      </app-list-group>
    }
    <ng-template #foot><ng-content /></ng-template>
  `,
})
export class DriverChargeGroups {
  readonly groups = input.required<readonly ChargeGroup[]>();
  readonly readOnly = input(false);
  readonly pay = output<DriverCharge>();

  protected readonly hasSchedule = computed(() => this.groups().some((g) => g.key === 'schedule'));

  private readonly external = inject(ExternalNavigationService);

  protected openInvoice(charge: DriverCharge): void {
    if (charge.checkoutUrl) this.external.openExternal(charge.checkoutUrl);
  }
}
