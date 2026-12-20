import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { VehicleBackLink } from '../components/vehicle-back-link/vehicle-back-link';
import { FinancingsList } from '../../financings/financings-list';

/**
 * Thin wrapper: renders the fleet-wide financings list scoped to a single vehicle.
 */
@Component({
  selector: 'app-gerencia-financings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [VehicleBackLink, FinancingsList],
  template: `
    <!-- A volta leva o nome do carro (VdMultas, 19/12), como as outras sub-páginas. -->
    <app-vehicle-back-link [vehicleId]="vehicleId()" />
    @if (vehicleId(); as id) {
      <app-financings-list [vehicleIdPrefilter]="id" />
    }
  `,
})
export class GerenciaFinancings {
  private readonly route = inject(ActivatedRoute);
  protected readonly vehicleId = signal<string>(this.route.snapshot.paramMap.get('id') ?? '');
}
