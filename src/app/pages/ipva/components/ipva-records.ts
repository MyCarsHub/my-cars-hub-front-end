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
import { formatBRL } from '../../../types/dashboard.types';
import type { IpvaRowView } from '../ipva-row';

/** The rows of the IPVA list in the new look, with its states and pages. It decides nothing. */
@Component({
  selector: 'app-ipva-records',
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
      noMatchText="Nenhum veículo corresponde à busca e à situação escolhidas."
      [emptyText]="emptyText()"
      ariaLabel="IPVA"
      pictureShape="wide"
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
      <ng-template dataListLeading let-row><app-vehicle-thumb [vehicle]="asRow(row).picture" /></ng-template>

      <ng-template dataListCell="vehicle" let-row let-card="card">
        @let r = asRow(row);
        <a
          data-ipva-open
          [routerLink]="['/veiculos', r.id, 'ipva']"
          [queryParams]="{ ipva: r.item.year }"
          [attr.aria-label]="'Abrir o IPVA ' + r.item.year + ' do veículo ' + r.plate"
          class="block rounded-lg font-semibold text-fg whitespace-nowrap tabular-nums focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-primary-400"
          >{{ r.plate }}</a
        >
        @if (!card) {
          <span class="block mt-1 text-xs font-normal text-fg-subtle">{{ r.model }}</span>
        }
      </ng-template>

      <ng-template dataListCell="installments" let-row let-card="card">
        <span class="tabular-nums">{{ asRow(row).paidOf }}{{ card ? ' pagas' : '' }}</span>
      </ng-template>

      <ng-template dataListCell="open" let-row let-card="card">
        @let r = asRow(row);
        <span class="whitespace-nowrap tabular-nums">{{ money(card ? r.phoneCents : r.item.openCents) }}</span>
      </ng-template>

      <ng-template dataListCell="status" let-row let-card="card">
        @let r = asRow(row);
        <span class="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
          <app-status-chip size="sm" [tone]="r.status.tone">{{ r.status.label }}</app-status-chip>
          @if (card) {
            <span data-ipva-note class="tabular-nums">{{ r.note }}</span>
          }
        </span>
        @if (!card && r.lateNote) {
          <span class="block mt-1 text-xs text-fg-subtle tabular-nums">{{ r.lateNote }}</span>
        }
      </ng-template>

      <ng-template dataListActions let-row>
        @let r = asRow(row);
        <a role="menuitem" dataListMenuItem [routerLink]="['/veiculos', r.id, 'ipva']" [queryParams]="{ ipva: r.item.year }">
          Ver parcelas
        </a>
      </ng-template>

      @if (can.change()) {
        <button dataListEmptyAction type="button" appButton="neutral" (click)="create.emit()">
          Adicionar o primeiro IPVA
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
export class IpvaRecords {
  readonly rows = input.required<readonly IpvaRowView[]>();
  readonly emptyText = input.required<string>();
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly create = output<void>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly router = inject(Router);
  protected readonly can = recordRights('EXPENSES');

  protected readonly noun = ['veículo', 'veículos'] as const;
  protected readonly money = formatBRL;
  protected readonly columns: readonly DataListColumn<IpvaRowView>[] = [
    { key: 'vehicle', header: 'Veículo', value: (r) => r.plate, primary: true },
    { key: 'installments', header: 'Parcelas', value: (r) => r.paidOf, card: 'below', nowrap: true },
    { key: 'next', header: 'Próxima', value: (r) => r.next, card: 'none', nowrap: true },
    {
      key: 'paid',
      header: 'Pago',
      kind: 'money-cents',
      value: (r) => r.item.paidCents,
      end: true,
      nowrap: true,
      card: 'none',
      optional: true,
    },
    {
      key: 'open',
      header: 'Falta',
      kind: 'money-cents',
      value: (r) => r.item.openCents,
      end: true,
      nowrap: true,
      card: 'end',
    },
    {
      key: 'total',
      header: 'Valor',
      kind: 'money-cents',
      value: (r) => r.item.totalCents,
      end: true,
      nowrap: true,
      card: 'none',
    },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status.label, card: 'line' },
  ];
  protected readonly rowId = (r: IpvaRowView): string => r.id;
  protected readonly actionsLabel = (r: IpvaRowView): string => `Ações do IPVA de ${r.plate}`;
  protected readonly menuHeader = (r: IpvaRowView): DataListMenuHeader => ({
    heading: r.plate,
    subtitle: r.model,
    photo: r.picture.photoUrl ?? null,
  });

  /** The context of an `ng-template` does not carry the type of the row. */
  protected asRow(row: unknown): IpvaRowView {
    return row as IpvaRowView;
  }

  protected open(r: IpvaRowView): void {
    void this.router.navigate(['/veiculos', r.id, 'ipva'], { queryParams: { ipva: r.item.year } });
  }
}
