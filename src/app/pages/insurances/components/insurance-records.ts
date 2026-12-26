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
import type { InsuranceListItem } from '../../../types/insurance.types';
import type { InsuranceRowView } from '../insurance-row';

/** The rows of the list of policies in the new look, with its states and pages. It decides nothing. */
@Component({
  selector: 'app-insurance-records',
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
      noMatchText="Nenhuma apólice encontrada com esses filtros."
      emptyText="Nenhum seguro cadastrado."
      ariaLabel="Seguros"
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
          data-insurance-open
          [routerLink]="['/seguros', r.id]"
          [attr.aria-label]="'Apólice de ' + r.plate"
          class="block rounded-lg font-semibold text-fg whitespace-nowrap tabular-nums focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-primary-400"
          >{{ r.plate }}</a
        >
        @if (!card) {
          <span class="block mt-1 text-xs font-normal text-fg-subtle">{{ r.model }}</span>
        }
      </ng-template>

      <ng-template dataListCell="insurer" let-row let-card="card">
        @let r = asRow(row);
        <span class="block wrap-anywhere">{{ r.item.insurer }}</span>
        @if (!card && r.policy) {
          <span class="block mt-1 text-xs text-fg-subtle tabular-nums wrap-anywhere">{{ r.policy }}</span>
        }
      </ng-template>

      <ng-template dataListCell="end" let-row>
        @let r = asRow(row);
        <span class="block whitespace-nowrap tabular-nums">{{ r.end }}</span>
        <span class="block mt-1 text-xs text-fg-subtle whitespace-nowrap tabular-nums">{{ r.since }}</span>
      </ng-template>

      <ng-template dataListCell="status" let-row let-card="card">
        @let r = asRow(row);
        <app-status-chip size="sm" [tone]="r.status.tone">{{ r.status.label }}</app-status-chip>
        @if (card) {
          <span data-insurance-note class="block mt-1 tabular-nums wrap-anywhere">{{ r.note }}</span>
        }
      </ng-template>

      <ng-template dataListActions let-row>
        @let r = asRow(row);
        <a role="menuitem" dataListMenuItem [routerLink]="['/seguros', r.id]">Ver detalhes</a>
        @if (r.canModify) {
          <a role="menuitem" dataListMenuItem [routerLink]="['/seguros', r.id, 'editar']">Editar</a>
          <button type="button" role="menuitem" dataListMenuItem (click)="canceled.emit(r.item)">
            Cancelar apólice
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
          Adicionar seguro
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
export class InsuranceRecords {
  readonly rows = input.required<readonly InsuranceRowView[]>();
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  /** The list of one car has no "Adicionar", like today. */
  readonly canCreate = input(true);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly canceled = output<InsuranceListItem>();
  readonly removed = output<InsuranceListItem>();
  readonly create = output<void>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly router = inject(Router);
  protected readonly can = recordRights('EXPENSES');

  protected readonly noun = ['apólice', 'apólices'] as const;
  protected readonly columns: readonly DataListColumn<InsuranceRowView>[] = [
    { key: 'vehicle', header: 'Veículo', value: (r) => r.plate, primary: true },
    { key: 'insurer', header: 'Seguradora', value: (r) => r.item.insurer, card: 'below' },
    { key: 'coverage', header: 'Cobertura', value: (r) => r.coverage, card: 'none' },
    { key: 'end', header: 'Vigência', value: (r) => r.end, card: 'none', nowrap: true },
    {
      key: 'deductible',
      header: 'Franquia',
      kind: 'money-cents',
      value: (r) => r.item.deductibleAmount,
      end: true,
      nowrap: true,
      card: 'none',
    },
    {
      key: 'premium',
      header: 'Prêmio',
      kind: 'money-cents',
      value: (r) => r.item.premiumAmount,
      end: true,
      nowrap: true,
      card: 'end',
    },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status.label, card: 'line' },
  ];
  protected readonly rowId = (r: InsuranceRowView): string => r.id;
  protected readonly actionsLabel = (r: InsuranceRowView): string => `Ações da apólice de ${r.plate}`;
  protected readonly menuHeader = (r: InsuranceRowView): DataListMenuHeader => ({
    heading: r.plate,
    subtitle: r.model,
    photo: r.picture.photoUrl ?? null,
  });

  /** The context of an `ng-template` does not carry the type of the row. */
  protected asRow(row: unknown): InsuranceRowView {
    return row as InsuranceRowView;
  }

  protected open(r: InsuranceRowView): void {
    void this.router.navigate(['/seguros', r.id]);
  }
}
