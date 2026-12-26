import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { PaidByBadge } from '../../../components/paid-by/paid-by-badge';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { rowAmounts } from '../../../services/row-amounts';
import type {
  MaintenanceListItem,
  MaintenanceStatus,
  MaintenanceType,
} from '../../../types/maintenance.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { daysUntil } from '../../../utils/near-day';
import {
  MAINTENANCE_STATUS_FILTER_OPTIONS,
  MAINTENANCE_TYPE_FILTER_OPTIONS,
} from '../../../utils/status-maps';
import { maintenanceRights } from '../maintenance-rights';
import { canTransition } from '../maintenance-row';

/** As linhas da lista no visual de hoje: cartões no celular, tabela no computador. */
@Component({
  selector: 'app-maintenances-list-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, BrlPipe, PaidByBadge, RouterLink],
  templateUrl: './maintenances-list-rows.html',
})
export class MaintenancesListRows {
  readonly items = input.required<readonly MaintenanceListItem[]>();
  readonly vehicles = input<ReadonlyMap<string, VehicleListItem>>(new Map());

  readonly conclude = output<MaintenanceListItem>();
  readonly canceled = output<MaintenanceListItem>();
  readonly removed = output<MaintenanceListItem>();

  private readonly router = inject(Router);
  private readonly today = todayInBusinessTz();
  protected readonly can = maintenanceRights();
  protected readonly showsCost = rowAmounts('EXPENSES');
  protected readonly canTransition = (m: MaintenanceListItem): boolean =>
    this.can.change() && canTransition(m);

  protected typeInfo(t: MaintenanceType): { label: string; chip: string } {
    const o = MAINTENANCE_TYPE_FILTER_OPTIONS.find((x) => x.value === t);
    return o ? { label: o.label, chip: o.chip } : { label: t, chip: 'bg-chip-neutral' };
  }

  protected statusInfo(s: MaintenanceStatus): { label: string; chip: string } {
    const o = MAINTENANCE_STATUS_FILTER_OPTIONS.find((x) => x.value === s);
    return o ? { label: o.label, chip: o.chip } : { label: s, chip: 'bg-chip-neutral' };
  }

  protected vehiclePlate(vehicleId: string): string {
    const v = this.vehicles().get(vehicleId);
    return v ? formatPlate(v.plate) : '—';
  }

  protected vehicleModel(vehicleId: string): string {
    const v = this.vehicles().get(vehicleId);
    return v ? formatVehicleLabel(v.brand, v.model) : '';
  }

  protected formatDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('pt-BR');
  }

  /** "Vencida" com a data já passada, "Próxima em Nd" dentro de 30 dias. */
  protected nextServiceBadge(iso: string | null): { label: string; chip: string } | null {
    if (!iso) return null;
    const days = daysUntil(iso, this.today);
    if (days < 0) return { label: 'Vencida', chip: 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300' };
    if (days <= 30) return { label: `Próxima em ${days}d`, chip: 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200' };
    return null;
  }

  protected openDetail(m: MaintenanceListItem): void {
    void this.router.navigate(['/manutencoes', m.id]);
  }
}
