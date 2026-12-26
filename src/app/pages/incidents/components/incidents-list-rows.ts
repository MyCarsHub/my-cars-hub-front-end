import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { PaidByBadge } from '../../../components/paid-by/paid-by-badge';
import { BrlPipe } from '../../../pipes/brl.pipe';
import {
  INCIDENT_INSURANCE_META,
  INCIDENT_RESOLUTION_META,
  INSURANCE_DIMENSION_LABEL,
  type IncidentInsuranceStatus,
  type IncidentResolutionStatus,
  type IncidentStatusMeta,
  RESOLUTION_DIMENSION_LABEL,
  type VehicleIncidentListItem,
} from '../../../types/vehicle-incident.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { incidentRights } from '../incident-rights';

/**
 * As linhas da lista no visual de hoje: cartões no celular, tabela no computador.
 *
 * Cada linha mostra AS DUAS situações com o prefixo da dimensão ("Veículo:" / "Seguro:") porque
 * elas avançam independentemente: sem o prefixo, "Resolvido" e "Indenizado" viram dois rótulos
 * verdes indistinguíveis.
 */
@Component({
  selector: 'app-incidents-list-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActionsMenu, BrlPipe, PaidByBadge, RouterLink],
  templateUrl: './incidents-list-rows.html',
})
export class IncidentsListRows {
  readonly items = input.required<readonly VehicleIncidentListItem[]>();
  readonly vehicles = input<ReadonlyMap<string, VehicleListItem>>(new Map());
  readonly removed = output<VehicleIncidentListItem>();

  private readonly router = inject(Router);
  protected readonly can = incidentRights();
  protected readonly resolutionDimensionLabel = RESOLUTION_DIMENSION_LABEL;
  protected readonly insuranceDimensionLabel = INSURANCE_DIMENSION_LABEL;

  protected resolutionMeta(status: IncidentResolutionStatus): IncidentStatusMeta {
    return INCIDENT_RESOLUTION_META[status];
  }

  protected insuranceMeta(status: IncidentInsuranceStatus): IncidentStatusMeta {
    return INCIDENT_INSURANCE_META[status];
  }

  protected vehiclePlate(vehicleId: string): string {
    const v = this.vehicles().get(vehicleId);
    return v ? formatPlate(v.plate) : '—';
  }

  protected vehicleModel(vehicleId: string): string {
    const v = this.vehicles().get(vehicleId);
    return v ? formatVehicleLabel(v.brand, v.model) : '';
  }

  protected formatDateTime(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  protected openDetail(incident: VehicleIncidentListItem): void {
    void this.router.navigate(['/sinistros', incident.id]);
  }
}
