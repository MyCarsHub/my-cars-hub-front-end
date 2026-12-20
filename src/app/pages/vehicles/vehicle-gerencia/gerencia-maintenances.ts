import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { VehicleBackLink } from '../components/vehicle-back-link/vehicle-back-link';
import { MaintenancesList } from '../../maintenances/maintenances-list';

/**
 * Thin wrapper: renders the fleet-wide maintenances list scoped to a single vehicle.
 */
@Component({
  selector: 'app-gerencia-maintenances',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [VehicleBackLink, MaintenancesList],
  template: `
    <!-- A volta leva o nome do carro (VdMultas, 19/12), como as outras sub-páginas. -->
    <app-vehicle-back-link [vehicleId]="vehicleId()" />
    @if (vehicleId(); as id) {
      <app-maintenances-list [vehicleIdPrefilter]="id" />
    }
  `,
})
export class GerenciaMaintenances {
  private readonly route = inject(ActivatedRoute);
  protected readonly vehicleId = signal<string>(this.route.snapshot.paramMap.get('id') ?? '');
}
