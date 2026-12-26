import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Button } from '../../../components/core/button/button';
import { Icon } from '../../../components/core/icon/icon';
import {
  DataList,
  DataListActions,
  DataListCell,
  DataListLeading,
  type DataListColumn,
  type DataListMenuHeader,
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { recordRights } from '../../../services/record-rights';
import type { Expense } from '../../../types/expense.types';
import type { ExpenseRowView } from '../expense-row';

/** The rows of the list of expenses in the new look, with its states and pages. It decides nothing. */
@Component({
  selector: 'app-expense-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    Icon,
    RouterLink,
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
      noMatchText="Nenhum gasto encontrado com esses filtros."
      [emptyText]="emptyText()"
      ariaLabel="Gastos"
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
      <ng-template dataListLeading let-row>
        <span
          aria-hidden="true"
          class="grid size-12 place-items-center rounded-full bg-surface-strong text-fg"
        >
          <app-icon [name]="asRow(row).icon" [size]="24" />
        </span>
      </ng-template>

      <ng-template dataListCell="description" let-row>
        @let r = asRow(row);
        <a
          data-expense-open
          [routerLink]="['/gastos', r.id]"
          class="block rounded-lg font-semibold text-fg wrap-anywhere focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-primary-400"
          >{{ r.description }}</a
        >
      </ng-template>

      <ng-template dataListCell="category" let-row let-card="card">
        @let r = asRow(row);
        @if (card) {
          <span data-expense-note class="tabular-nums">{{ r.note }}</span>
        } @else {
          {{ r.category }}
        }
      </ng-template>

      <ng-template dataListCell="vehicle" let-row>
        @let r = asRow(row);
        <span class="block whitespace-nowrap tabular-nums">{{ r.plate }}</span>
        @if (r.model) {
          <span class="block mt-1 text-xs text-fg-subtle">{{ r.model }}</span>
        }
      </ng-template>

      <ng-template dataListActions let-row>
        @let r = asRow(row);
        @if (can.change()) {
          <a role="menuitem" dataListMenuItem [routerLink]="['/gastos', r.id, 'editar']">Editar</a>
        }
        @if (can.remove()) {
          <button type="button" role="menuitem" dataListMenuItem="danger" (click)="removed.emit(r.item)">
            Excluir
          </button>
        }
      </ng-template>

      @if (can.change()) {
        <a dataListEmptyAction appButton="neutral" routerLink="/gastos/novo">Lançar gasto</a>
      }
    </app-data-list>
  `,
})
export class ExpenseRecords {
  readonly rows = input.required<readonly ExpenseRowView[]>();
  readonly emptyText = input.required<string>();
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly removed = output<Expense>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly router = inject(Router);
  protected readonly can = recordRights('EXPENSES');
  protected readonly noun = ['gasto', 'gastos'] as const;
  protected readonly columns: readonly DataListColumn<ExpenseRowView>[] = [
    { key: 'description', header: 'Descrição', value: (r) => r.description, primary: true },
    { key: 'category', header: 'Categoria', value: (r) => r.category, card: 'line' },
    { key: 'day', header: 'Data', value: (r) => r.day, card: 'none', nowrap: true },
    { key: 'vehicle', header: 'Veículo', value: (r) => r.plate, card: 'none' },
    {
      key: 'amount',
      header: 'Valor',
      kind: 'money-cents',
      value: (r) => r.cents,
      end: true,
      nowrap: true,
      card: 'end',
    },
  ];
  protected readonly rowId = (r: ExpenseRowView): string => r.id;
  protected readonly actionsLabel = (r: ExpenseRowView): string => `Ações do gasto ${r.description}`;
  protected readonly menuHeader = (r: ExpenseRowView): DataListMenuHeader => ({
    heading: r.description,
    subtitle: r.note,
  });

  /** The context of an `ng-template` does not carry the type of the row. */
  protected asRow(row: unknown): ExpenseRowView {
    return row as ExpenseRowView;
  }

  protected open(r: ExpenseRowView): void {
    void this.router.navigate(['/gastos', r.id]);
  }
}
