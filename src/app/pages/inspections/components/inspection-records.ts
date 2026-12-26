import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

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
import { INSPECTIONS_ROOT } from '../driver/driver-inspection-guide';
import type { InspectionRowView } from '../inspection-row';

/** The rows of the inspection list in the new look, with its states and pages. It decides nothing. */
@Component({
  selector: 'app-inspection-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    ListCount,
    NgTemplateOutlet,
    RouterLink,
    StatusChip,
    VehicleThumb,
  ],
  host: { class: 'block' },
  templateUrl: './inspection-records.html',
})
export class InspectionRecords {
  readonly rows = input.required<readonly InspectionRowView[]>();
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly router = inject(Router);
  protected readonly root = inject(INSPECTIONS_ROOT);
  protected readonly can = recordRights('INSPECTIONS');

  protected readonly noun = ['vistoria', 'vistorias'] as const;
  protected readonly columns: readonly DataListColumn<InspectionRowView>[] = [
    { key: 'vehicle', header: 'Veículo', value: (r) => r.plate, primary: true },
    { key: 'driver', header: 'Motorista', value: (r) => r.driver, card: 'below' },
    { key: 'kind', header: 'Tipo', value: (r) => r.kind, card: 'none' },
    { key: 'day', header: 'Data', value: (r) => r.day, card: 'none', nowrap: true },
    { key: 'photos', header: 'Fotos', value: (r) => r.photos, card: 'none', nowrap: true },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status.label, card: 'line' },
  ];
  protected readonly rowId = (r: InspectionRowView): string => r.id;
  protected readonly actionsLabel = (r: InspectionRowView): string => `Ações da vistoria de ${r.plate}`;
  protected readonly menuHeader = (r: InspectionRowView): DataListMenuHeader => ({
    heading: r.plate,
    subtitle: r.driver,
    photo: r.picture.photoUrl ?? null,
  });

  /** The context of an `ng-template` does not carry the type of the row. */
  protected asRow(row: unknown): InspectionRowView {
    return row as InspectionRowView;
  }

  protected open(r: InspectionRowView): void {
    void this.router.navigate([this.root, r.id]);
  }
}
