import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Button } from '../../../components/core/button/button';
import { Initials } from '../../../components/core/initials/initials';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import {
  DataList,
  DataListActions,
  DataListCell,
  DataListLeading,
  type DataListColumn,
  type DataListMenuHeader,
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { ListCount } from '../../../components/lists/list-count';
import { recordRights } from '../../../services/record-rights';
import type { Adjustment } from '../../../types/adjustment.types';
import type { AdjustmentRowView } from '../adjustment-list-view';

/** The rows of the list of adjustments in the new look, with its states and pages. It decides nothing. */
@Component({
  selector: 'app-adjustment-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    ListCount,
    Initials,
    RouterLink,
    StatusChip,
  ],
  host: { class: 'block' },
  template: `
    <app-data-list
      [columns]="columns"
      [rows]="rows()"
      [rowId]="rowId"
      [loading]="loading()"
      [error]="error()"
      [filtered]="filtered()"
      noMatchText="Nenhum ajuste encontrado com esses filtros."
      [emptyText]="emptyText()"
      ariaLabel="Ajustes"
      cardsBelow="lg"
      [fit]="true"
      [rowTarget]="true"
      [animateRows]="true"
      [actionsLabel]="actionsLabel"
      [menuHeader]="menuHeader"
      [page]="page()"
      [totalPages]="totalPages()"
      [total]="total()"
      [itemNoun]="noun"
      (rowActivate)="open($event)"
      (pageChange)="pageChange.emit($event)"
      (retry)="retry.emit()"
      (clearFilters)="clearFilters.emit()"
    >
      <ng-template dataListLeading let-row><app-initials [name]="asRow(row).driver" /></ng-template>

      <ng-template dataListCell="driver" let-row>
        @let r = asRow(row);
        <a
          data-adjustment-open
          [routerLink]="['/ajustes', r.id]"
          [attr.aria-label]="r.driver + ', ' + r.description"
          class="block rounded-lg font-semibold text-fg wrap-anywhere focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-primary-400"
          >{{ r.driver }}</a
        >
      </ng-template>

      <ng-template dataListCell="status" let-row let-card="card">
        @let r = asRow(row);
        <app-status-chip size="sm" [tone]="r.status.tone" data-adjustment-status>{{ r.status.label }}</app-status-chip>
        @if (card) {
          <span data-adjustment-note class="ml-2 tabular-nums whitespace-nowrap">{{ r.note }}</span>
        }
      </ng-template>

      <ng-template dataListActions let-row>
        @let r = asRow(row);
        <a role="menuitem" dataListMenuItem [routerLink]="['/ajustes', r.id]">Ver ajuste</a>
        @if (r.canCopyPix) {
          <button
            type="button"
            role="menuitem"
            dataListMenuItem
            data-copy-pix
            [disabled]="copying()"
            (click)="copyPix.emit(r.item)"
          >
            Copiar Pix copia-e-cola
          </button>
        }
      </ng-template>

      @if (can.change()) {
        <a dataListEmptyAction appButton="neutral" routerLink="/ajustes/novo">Criar ajuste</a>
      }
    </app-data-list>
    <app-list-count
      [total]="total()"
      [totalPages]="totalPages()"
      [noun]="noun"
      [quiet]="loading() || !!error() || filtered()"
    />
  `,
})
export class AdjustmentRecords {
  readonly rows = input.required<readonly AdjustmentRowView[]>();
  readonly emptyText = input.required<string>();
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  /** A Pix code is on its way: no second request. */
  readonly copying = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly copyPix = output<Adjustment>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly router = inject(Router);
  protected readonly can = recordRights('CHARGES');

  protected readonly noun = ['ajuste', 'ajustes'] as const;
  protected readonly columns: readonly DataListColumn<AdjustmentRowView>[] = [
    { key: 'driver', header: 'Motorista', value: (r) => r.driver, primary: true },
    { key: 'description', header: 'Descrição', value: (r) => r.description, card: 'below' },
    { key: 'due', header: 'Vencimento', value: (r) => r.due, card: 'none', nowrap: true },
    {
      key: 'amount',
      header: 'Valor',
      kind: 'money-cents',
      value: (r) => r.cents,
      end: true,
      nowrap: true,
      card: 'end',
    },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status.label, card: 'line' },
  ];
  protected readonly rowId = (r: AdjustmentRowView): string => r.id;
  protected readonly actionsLabel = (r: AdjustmentRowView): string =>
    `Ações do ajuste de ${r.driver}, ${r.description}`;
  protected readonly menuHeader = (r: AdjustmentRowView): DataListMenuHeader => ({
    heading: r.driver,
    subtitle: r.description,
  });

  /** The context of an `ng-template` does not carry the type of the row. */
  protected asRow(row: unknown): AdjustmentRowView {
    return row as AdjustmentRowView;
  }

  protected open(r: AdjustmentRowView): void {
    void this.router.navigate(['/ajustes', r.id]);
  }
}
