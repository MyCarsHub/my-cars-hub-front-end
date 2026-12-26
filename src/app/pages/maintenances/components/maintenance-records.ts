import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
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
import {
  VehicleThumb,
  type VehicleThumbSource,
} from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { rowAmounts } from '../../../services/row-amounts';
import type { MaintenanceListItem } from '../../../types/maintenance.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { maintenanceRights } from '../maintenance-rights';
import type { MaintenanceRowView } from '../maintenance-row';

/**
 * Os registros da lista de Manutenções no visual novo (hoje: `app-maintenances-list-rows`), com os
 * estados e a paginação. Não decide nada: diz o que foi pedido e a página faz.
 */
@Component({
  selector: 'app-maintenance-records',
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
  templateUrl: './maintenance-records.html',
})
export class MaintenanceRecords {
  readonly rows = input.required<readonly MaintenanceRowView[]>();
  readonly vehicles = input<ReadonlyMap<string, VehicleListItem>>(new Map());

  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly conclude = output<MaintenanceListItem>();
  readonly canceled = output<MaintenanceListItem>();
  readonly removed = output<MaintenanceListItem>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly router = inject(Router);
  protected readonly can = maintenanceRights();

  protected readonly noun = ['manutenção', 'manutenções'] as const;
  private readonly showsCost = rowAmounts('EXPENSES');
  protected readonly columns = computed(() =>
    this.allColumns.filter((column) => column.key !== 'cost' || this.showsCost()),
  );
  private readonly allColumns: readonly DataListColumn<MaintenanceRowView>[] = [
    { key: 'vehicle', header: 'Veículo', value: (r) => r.plate, primary: true },
    { key: 'service', header: 'Serviço', value: (r) => r.item.description, card: 'below' },
    { key: 'type', header: 'Tipo', value: (r) => r.type, card: 'none' },
    { key: 'day', header: 'Data', value: (r) => r.day, card: 'none', nowrap: true },
    { key: 'next', header: 'Próxima', value: (r) => r.next, card: 'none', nowrap: true },
    {
      key: 'cost',
      header: 'Custo',
      kind: 'money-cents',
      value: (r) => r.item.costCents,
      end: true,
      nowrap: true,
      card: 'end',
    },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status.label, card: 'line' },
  ];
  protected readonly rowId = (r: MaintenanceRowView): string => r.item.id;
  protected readonly actionsLabel = (r: MaintenanceRowView): string => `Ações da manutenção de ${r.plate}`;
  protected readonly menuHeader = (r: MaintenanceRowView): DataListMenuHeader => ({
    heading: r.plate,
    subtitle: r.item.description,
    photo: this.vehicles().get(r.item.vehicleId)?.photoUrl ?? null,
  });

  /** O contexto do `ng-template` não carrega o tipo da linha. */
  protected asRow(row: unknown): MaintenanceRowView {
    return row as MaintenanceRowView;
  }

  protected picture(r: MaintenanceRowView): VehicleThumbSource {
    return this.vehicles().get(r.item.vehicleId) ?? {};
  }

  protected open(r: MaintenanceRowView): void {
    void this.router.navigate(['/manutencoes', r.item.id]);
  }
}
