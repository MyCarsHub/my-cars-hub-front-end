import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Button } from '../../../components/core/button/button';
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
import { VehicleThumb } from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { recordRights } from '../../../services/record-rights';
import type { FinancingListItem } from '../../../types/vehicle.types';
import type { FinancingRowView } from '../financing-row';

/** The rows of the list of financings in the new look, with its states and pages. It decides nothing. */
@Component({
  selector: 'app-financing-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    ListCount,
    RouterLink,
    StatusChip,
    VehicleThumb,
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
      noMatchText="Nenhum financiamento encontrado com esses filtros."
      emptyText="Nenhum financiamento cadastrado."
      ariaLabel="Financiamentos"
      pictureShape="wide"
      cardsBelow="lg"
      [fit]="true"
      [rowTarget]="true"
      [animateRows]="true"
      [hasActions]="can.change"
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
      <ng-template dataListLeading let-row><app-vehicle-thumb [vehicle]="asRow(row).picture" /></ng-template>

      <ng-template dataListCell="vehicle" let-row let-card="card">
        @let r = asRow(row);
        <a
          data-financing-open
          [routerLink]="['/financiamentos', r.id]"
          [attr.aria-label]="'Financiamento de ' + r.plate"
          class="block rounded-lg font-semibold text-fg whitespace-nowrap tabular-nums focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-primary-400"
          >{{ r.plate }}</a
        >
        @if (!card) {
          <span class="block mt-1 text-xs font-normal text-fg-subtle">{{ r.model }}</span>
        }
      </ng-template>

      <ng-template dataListCell="status" let-row let-card="card">
        @let r = asRow(row);
        <span class="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <app-status-chip size="sm" [tone]="r.status.tone">{{ r.status.label }}</app-status-chip>
          @if (card) {
            <span data-financing-note class="tabular-nums">{{ r.note }}</span>
          }
        </span>
        @if (!card && r.statusNote) {
          <span class="block mt-1 text-xs text-fg-subtle tabular-nums">{{ r.statusNote }}</span>
        }
      </ng-template>

      <ng-template dataListActions let-row>
        @let r = asRow(row);
        <a role="menuitem" dataListMenuItem [routerLink]="['/financiamentos', r.id]">Ver detalhes</a>
        @if (r.canPayOff) {
          <button type="button" role="menuitem" dataListMenuItem="success" (click)="payOff.emit(r.item)">
            Quitar
          </button>
        }
        @if (can.remove()) {
          <button type="button" role="menuitem" dataListMenuItem="danger" (click)="removed.emit(r.item)">
            Excluir
          </button>
        }
      </ng-template>

      @if (canCreate()) {
        <button dataListEmptyAction type="button" appButton="neutral" (click)="create.emit()">
          Adicionar financiamento
        </button>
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
export class FinancingRecords {
  readonly rows = input.required<readonly FinancingRowView[]>();
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  /** The list of one car has no "Adicionar", like today. */
  readonly canCreate = input(true);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly payOff = output<FinancingListItem>();
  readonly removed = output<FinancingListItem>();
  readonly create = output<void>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly router = inject(Router);
  protected readonly can = recordRights('EXPENSES');

  protected readonly noun = ['financiamento', 'financiamentos'] as const;
  protected readonly columns: readonly DataListColumn<FinancingRowView>[] = [
    { key: 'vehicle', header: 'Veículo', value: (r) => r.plate, primary: true },
    { key: 'contract', header: 'Contrato', value: (r) => r.contractDay, card: 'none', nowrap: true },
    {
      key: 'purchase',
      header: 'Compra',
      kind: 'money-cents',
      value: (r) => r.item.purchasePrice,
      end: true,
      nowrap: true,
      card: 'none',
    },
    { key: 'installments', header: 'Parcelas', value: (r) => r.installments, card: 'below', nowrap: true },
    {
      key: 'installment',
      header: 'Parcela',
      kind: 'money-cents',
      value: (r) => r.item.installmentAmount,
      end: true,
      nowrap: true,
      card: 'end',
    },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status.label, card: 'line' },
  ];
  protected readonly rowId = (r: FinancingRowView): string => r.id;
  protected readonly actionsLabel = (r: FinancingRowView): string => `Ações do financiamento de ${r.plate}`;
  protected readonly menuHeader = (r: FinancingRowView): DataListMenuHeader => ({
    heading: r.plate,
    subtitle: r.model,
    photo: r.picture.photoUrl ?? null,
  });

  /** The context of an `ng-template` does not carry the type of the row. */
  protected asRow(row: unknown): FinancingRowView {
    return row as FinancingRowView;
  }

  protected open(r: FinancingRowView): void {
    void this.router.navigate(['/financiamentos', r.id]);
  }
}
