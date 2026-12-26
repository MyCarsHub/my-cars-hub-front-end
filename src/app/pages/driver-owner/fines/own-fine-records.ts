import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../components/core/icon/icon';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import {
  DataList,
  DataListActions,
  DataListCell,
  type DataListColumn,
  DataListLeading,
  type DataListMenuHeader,
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { ListCount } from '../../../components/lists/list-count';
import type { DriverFine } from '../../../types/driver-fine.types';
import { brl, ddmm, ddmmyyyy } from '../../driver-finance/driver-finance.calc';
import { canPay, dueText, severityText, statusOf } from './own-fines.model';

/** The fines of his car on the shared list. A tap opens the fine. */
@Component({
  selector: 'app-own-fine-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DataList, DataListActions, DataListCell, DataListLeading, DataListMenuItem, Icon, ListCount, RouterLink, StatusChip],
  host: { class: 'block min-w-0' },
  template: `
    <app-data-list
      [columns]="columns"
      [rows]="rows()"
      [rowId]="rowId"
      [loading]="loading()"
      [error]="error()"
      [filtered]="filtered()"
      noMatchText="Nenhuma multa encontrada com estes filtros."
      emptyText="Nenhuma multa por aqui."
      ariaLabel="Suas multas"
      cardsBelow="lg"
      [rowTarget]="true"
      [actionsLabel]="actionsLabel"
      [menuHeader]="menuHeader"
      [page]="page()"
      [totalPages]="totalPages()"
      [total]="total()"
      [itemNoun]="noun"
      (rowActivate)="open.emit(asFine($event))"
      (pageChange)="pageChange.emit($event)"
      (retry)="retry.emit()"
      (clearFilters)="clearFilters.emit()"
    >
      <ng-template dataListLeading>
        <span aria-hidden="true" class="grid size-12 place-items-center rounded-full bg-surface-strong text-fg">
          <app-icon name="alert" [size]="24" />
        </span>
      </ng-template>
      <ng-template dataListCell="name" let-row let-card="card">
        {{ asFine(row).description }}
        <span class="mt-1 block text-sm/5 font-normal text-fg-body">{{ under(asFine(row), card) }}</span>
      </ng-template>
      <ng-template dataListCell="status" let-row>
        <span class="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <app-status-chip [tone]="status(row).tone">{{ status(row).label }}</app-status-chip>
          @if (due(row); as text) {
            <span class="whitespace-nowrap lg:hidden">{{ text }}</span>
          }
        </span>
      </ng-template>
      <ng-template dataListActions let-row>
        @if (canPay(asFine(row))) {
          <button type="button" dataListMenuItem data-fine-pay (click)="pay.emit(asFine(row))">
            <app-icon name="check" [size]="24" /> Marcar como paga
          </button>
        }
        @if (asFine(row).editable) {
          <a dataListMenuItem data-fine-edit [routerLink]="['/minhas-multas', asFine(row).id, 'editar']">
            <app-icon name="edit" [size]="24" /> Editar
          </a>
          <button type="button" dataListMenuItem="danger" data-fine-remove (click)="remove.emit(asFine(row))">
            <app-icon name="trash" [size]="24" /> Excluir
          </button>
        } @else {
          <button type="button" dataListMenuItem data-fine-open (click)="open.emit(asFine(row))">
            <app-icon name="file" [size]="24" /> Ver a multa
          </button>
        }
      </ng-template>
    </app-data-list>
    <app-list-count [total]="total()" [totalPages]="totalPages()" [noun]="noun" [quiet]="loading() || !!error() || filtered()" />
  `,
})
export class OwnFineRecords {
  readonly today = input.required<string>();
  readonly rows = input.required<readonly DriverFine[]>();
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input(0);

  readonly open = output<DriverFine>();
  readonly pay = output<DriverFine>();
  readonly remove = output<DriverFine>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  protected readonly canPay = canPay;
  protected readonly noun = ['multa', 'multas'] as const;
  protected readonly rowId = (fine: DriverFine): string => fine.id;
  protected readonly actionsLabel = (fine: DriverFine): string =>
    `Ações da multa ${fine.description}, ${brl(fine.amountCents)}`;
  protected readonly menuHeader = (fine: DriverFine): DataListMenuHeader => ({
    heading: fine.description,
    subtitle: [brl(fine.amountCents), dueText(fine, this.today())].filter(Boolean).join(', '),
  });
  protected readonly columns: readonly DataListColumn<DriverFine>[] = [
    { key: 'name', header: 'Infração', value: (f) => f.description, primary: true },
    {
      key: 'severity',
      header: 'Gravidade',
      value: (f) => severityText(f) || null,
      card: 'none',
    },
    {
      key: 'due',
      header: 'Vencimento',
      value: (f) => (f.dueDate ? ddmmyyyy(f.dueDate) : null),
      card: 'none',
      nowrap: true,
    },
    { key: 'amount', header: 'Valor', kind: 'money-cents', value: (f) => f.amountCents, end: true, card: 'end' },
    {
      key: 'status',
      header: 'Situação',
      kind: 'status',
      value: (f) => statusOf(f, this.today()).label,
      tone: (f) => statusOf(f, this.today()).tone,
      card: 'line',
    },
  ];

  /** The phone has no column for the severity; the table has no line for the place and the day. */
  protected under(fine: DriverFine, card: boolean): string {
    const day = ddmm(fine.infractionDate.slice(0, 10));
    if (card) return severityText(fine) || day;
    return [fine.location, day].filter(Boolean).join(', ');
  }

  /** The list's templates do not know the type of the row. */
  protected readonly asFine = (row: unknown): DriverFine => row as DriverFine;
  protected readonly status = (row: unknown) => statusOf(row as DriverFine, this.today());
  protected readonly due = (row: unknown) => dueText(row as DriverFine, this.today());
}
