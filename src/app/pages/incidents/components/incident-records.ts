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
import { BrlPipe } from '../../../pipes/brl.pipe';
import type { VehicleIncidentListItem } from '../../../types/vehicle-incident.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { incidentRights } from '../incident-rights';
import type { IncidentRowView } from '../incident-row';

/**
 * Os registros da lista de Sinistros no visual novo (hoje: `app-incidents-list-rows`), com os
 * estados e a paginação. Não decide nada: diz o que foi pedido e a página faz.
 */
@Component({
  selector: 'app-incident-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BrlPipe,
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
  templateUrl: './incident-records.html',
})
export class IncidentRecords {
  readonly rows = input.required<readonly IncidentRowView[]>();
  readonly vehicles = input<ReadonlyMap<string, VehicleListItem>>(new Map());

  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly removed = output<VehicleIncidentListItem>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly router = inject(Router);

  protected readonly noun = ['sinistro', 'sinistros'] as const;
  protected readonly can = incidentRights();
  protected readonly columns = computed(() =>
    this.can.seesValues() ? this.all : this.all.filter((column) => column.kind !== 'money-cents'),
  );
  private readonly all: readonly DataListColumn<IncidentRowView>[] = [
    { key: 'vehicle', header: 'Veículo', value: (r) => r.plate, primary: true },
    { key: 'type', header: 'Tipo', value: (r) => r.item.incidentTypeLabel, card: 'below' },
    { key: 'day', header: 'Data', value: (r) => r.day, card: 'none', nowrap: true },
    { key: 'insurance', header: 'Seguro', value: (r) => r.item.insuranceStatusLabel, card: 'none' },
    {
      key: 'estimated',
      header: 'Estimado',
      kind: 'money-cents',
      value: (r) => r.item.estimatedCostCents,
      end: true,
      nowrap: true,
      card: 'none',
    },
    {
      key: 'actual',
      header: 'Custo real',
      kind: 'money-cents',
      value: (r) => r.item.actualCostCents,
      end: true,
      nowrap: true,
      card: 'end',
    },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status.label, card: 'line' },
  ];
  protected readonly rowId = (r: IncidentRowView): string => r.item.id;
  protected readonly actionsLabel = (r: IncidentRowView): string => `Ações do sinistro de ${r.plate}`;
  protected readonly menuHeader = (r: IncidentRowView): DataListMenuHeader => ({
    heading: r.plate,
    subtitle: r.title,
    photo: this.vehicles().get(r.item.vehicleId)?.photoUrl ?? null,
  });

  /** O contexto do `ng-template` não carrega o tipo da linha. */
  protected asRow(row: unknown): IncidentRowView {
    return row as IncidentRowView;
  }

  protected picture(r: IncidentRowView): VehicleThumbSource {
    return this.vehicles().get(r.item.vehicleId) ?? {};
  }

  protected open(r: IncidentRowView): void {
    void this.router.navigate(['/sinistros', r.item.id]);
  }
}
