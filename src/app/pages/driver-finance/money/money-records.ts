import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { Icon } from '../../../components/core/icon/icon';
import {
  DataList,
  DataListActions,
  DataListCell,
  type DataListColumn,
  DataListLeading,
  type DataListMenuHeader,
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { brl, decimal, integer, relativeDay } from '../driver-finance.calc';
import type { LedgerItem, LedgerType } from '../driver-finance.types';
import { iconOf, nameOf, rideLine } from './money.model';

/** The entries of Ganhos and Custos, on the shared list. A tap opens the entry to edit. */
@Component({
  selector: 'app-money-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DataList, DataListActions, DataListCell, DataListLeading, DataListMenuItem, Icon],
  host: { class: 'block min-w-0' },
  template: `
    <app-data-list
      [columns]="columns()"
      [rows]="rows()"
      [rowId]="rowId"
      [loading]="loading()"
      [error]="error()"
      [filtered]="filtered()"
      noMatchText="Nenhum lançamento encontrado com estes filtros."
      emptyText="Nenhum lançamento neste período."
      [ariaLabel]="type() === 'INCOME' ? 'Seus ganhos' : 'Seus custos'"
      cardsBelow="lg"
      [rowTarget]="true"
      [actionsLabel]="actionsLabel"
      [menuHeader]="menuHeader"
      [page]="page()"
      [totalPages]="totalPages()"
      [total]="total()"
      [itemNoun]="noun"
      (rowActivate)="edit.emit(asItem($event))"
      (pageChange)="pageChange.emit($event)"
      (retry)="retry.emit()"
      (clearFilters)="clearFilters.emit()"
    >
      <ng-template dataListLeading let-row>
        <span
          aria-hidden="true"
          class="grid size-12 place-items-center rounded-full bg-surface-strong text-fg"
        >
          <app-icon [name]="icon(row)" [size]="24" />
        </span>
      </ng-template>
      <ng-template dataListCell="name" let-row let-card="card">
        {{ name(asItem(row)) }}
        @if (card && under(asItem(row)); as text) {
          <span class="mt-1 block text-sm/5 font-normal text-fg-body">{{ text }}</span>
        }
      </ng-template>
      <ng-template dataListActions let-row>
        <button type="button" dataListMenuItem data-row-edit (click)="edit.emit(asItem(row))">
          <app-icon name="edit" [size]="24" /> Editar
        </button>
        <button
          type="button"
          dataListMenuItem="danger"
          data-row-remove
          (click)="remove.emit(asItem(row))"
        >
          <app-icon name="trash" [size]="24" /> Excluir
        </button>
      </ng-template>
    </app-data-list>
  `,
})
export class MoneyRecords {
  readonly type = input.required<LedgerType>();
  readonly today = input.required<string>();
  readonly rows = input.required<readonly LedgerItem[]>();
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input(0);

  readonly edit = output<LedgerItem>();
  readonly remove = output<LedgerItem>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  protected readonly noun = ['lançamento', 'lançamentos'] as const;
  protected readonly rowId = (i: LedgerItem): string => i.id;
  protected readonly actionsLabel = (i: LedgerItem): string =>
    `Ações de ${nameOf(i)}, ${brl(i.amount)}, ${relativeDay(i.date, this.today())}`;
  protected readonly menuHeader = (i: LedgerItem): DataListMenuHeader => ({
    heading: nameOf(i),
    subtitle: `${brl(i.amount)}, ${relativeDay(i.date, this.today())}`,
  });

  protected readonly columns = computed<readonly DataListColumn<LedgerItem>[]>(() => {
    const day = (i: LedgerItem) => relativeDay(i.date, this.today());
    const income = this.type() === 'INCOME';
    const amount: DataListColumn<LedgerItem> = {
      key: 'amount',
      header: 'Valor',
      kind: 'money-cents',
      value: (i) => i.amount,
      end: true,
      card: 'end',
    };
    if (income) {
      return [
        { key: 'name', header: 'App', value: nameOf, primary: true },
        { key: 'day', header: 'Dia', value: day, card: 'line', nowrap: true },
        { key: 'rides', header: 'Corridas', value: (i) => i.rides, card: 'none' },
        {
          key: 'hours',
          header: 'Tempo',
          value: (i) => (i.hours === null ? null : `${decimal(i.hours, 2)} h`),
          card: 'none',
          nowrap: true,
        },
        {
          key: 'km',
          header: 'Km',
          value: (i) => (i.km === null ? null : `${integer(i.km)} km`),
          card: 'none',
          nowrap: true,
        },
        amount,
      ];
    }
    return [
      { key: 'name', header: 'Categoria', value: nameOf, primary: true },
      { key: 'day', header: 'Dia', value: day, card: 'line', nowrap: true },
      {
        key: 'odometer',
        header: 'Km do carro',
        value: (i) => (i.odometerKm === null ? null : `${integer(i.odometerKm)} km`),
        card: 'none',
        nowrap: true,
      },
      amount,
    ];
  });

  protected readonly name = nameOf;
  /** The phone row has no columns: the ride numbers or the odometer go under the name. */
  protected under(item: LedgerItem): string | null {
    if (item.type === 'INCOME') return rideLine(item);
    return item.odometerKm === null ? item.notes : `${integer(item.odometerKm)} km no painel`;
  }

  /** The list's templates do not know the type of the row. */
  protected readonly asItem = (row: unknown): LedgerItem => row as LedgerItem;
  protected readonly icon = (row: unknown) => iconOf(row as LedgerItem);
}
