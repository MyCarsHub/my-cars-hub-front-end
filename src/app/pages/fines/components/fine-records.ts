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
import type { DataListNote } from '../../../components/lists/data-list/data-list-state';
import { ListCount } from '../../../components/lists/list-count';
import {
  VehicleThumb,
  type VehicleThumbSource,
} from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import type { FineListItem } from '../../../types/fine.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { fineRights, mayCharge, mayDecide, mayPay } from '../fine-rights';
import { FINE_DETAIL_ACTION_QUERY, type FineRowView } from '../fine-row';

/**
 * Os registros da lista de Multas no visual novo (hoje: `app-fines-list-rows`), com os estados e a
 * paginação. Não decide nada: diz o que foi pedido e a página faz.
 */
@Component({
  selector: 'app-fine-records',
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
  templateUrl: './fine-records.html',
})
export class FineRecords {
  readonly rows = input.required<readonly FineRowView[]>();
  /** Os carros da empresa, por id: a foto de cada linha. */
  readonly vehicles = input<ReadonlyMap<string, VehicleListItem>>(new Map());

  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  /** O que dizer quando não há nenhuma multa: depende da busca automática (`lookupEmpty`). */
  readonly empty = input<DataListNote | null>(null);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly decide = output<FineListItem>();
  readonly removed = output<FineListItem>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  private readonly router = inject(Router);
  protected readonly can = fineRights();
  protected readonly mayDecide = mayDecide;
  protected readonly mayCharge = mayCharge;
  protected readonly mayPay = mayPay;

  protected readonly chargeQuery = {
    [FINE_DETAIL_ACTION_QUERY.param]: FINE_DETAIL_ACTION_QUERY.charge,
  };
  protected readonly paidQuery = { [FINE_DETAIL_ACTION_QUERY.param]: FINE_DETAIL_ACTION_QUERY.paid };

  protected readonly noun = ['multa', 'multas'] as const;
  protected readonly columns: readonly DataListColumn<FineRowView>[] = [
    { key: 'vehicle', header: 'Veículo', value: (r) => r.plate, primary: true },
    { key: 'fine', header: 'Infração', value: (r) => r.fine.description, card: 'below' },
    { key: 'driver', header: 'Motorista', value: (r) => r.driver, card: 'none' },
    { key: 'due', header: 'Vencimento', value: (r) => r.due, card: 'none', nowrap: true },
    {
      key: 'amount',
      header: 'Valor',
      kind: 'money-cents',
      value: (r) => r.fine.amountCents,
      end: true,
      nowrap: true,
      card: 'end',
    },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status.label, card: 'line' },
  ];
  protected readonly rowId = (r: FineRowView): string => r.fine.id;
  protected readonly actionsLabel = (r: FineRowView): string => `Ações da multa de ${r.plate}`;
  protected readonly menuHeader = (r: FineRowView): DataListMenuHeader => ({
    heading: r.plate,
    subtitle: r.fine.description,
    photo: this.vehicles().get(r.fine.vehicleId)?.photoUrl ?? null,
  });

  /** O contexto do `ng-template` não carrega o tipo da linha. */
  protected asRow(row: unknown): FineRowView {
    return row as FineRowView;
  }

  protected picture(r: FineRowView): VehicleThumbSource {
    return this.vehicles().get(r.fine.vehicleId) ?? {};
  }

  protected open(r: FineRowView): void {
    void this.router.navigate(['/multas', r.fine.id]);
  }
}
