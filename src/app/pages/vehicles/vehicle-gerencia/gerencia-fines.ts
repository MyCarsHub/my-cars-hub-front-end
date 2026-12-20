import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { VehicleBackLink } from '../components/vehicle-back-link/vehicle-back-link';
import { FinesList } from '../../fines/fines-list';

/**
 * Thin wrapper: renders the fleet-wide fines list scoped to a single vehicle
 * via the `vehicleIdPrefilter` input. Adds a breadcrumb back to the Gerência hub.
 */
@Component({
  selector: 'app-gerencia-fines',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [VehicleBackLink, FinesList],
  template: `
    <!-- A volta leva o nome do carro (VdMultas, 19/12), como as outras sub-páginas. -->
    <app-vehicle-back-link [vehicleId]="vehicleId()" />
    @if (vehicleId(); as id) {
      <app-fines-list [vehicleIdPrefilter]="id" />
    }
  `,
})
export class GerenciaFines {
  private readonly route = inject(ActivatedRoute);
  protected readonly vehicleId = signal<string>(this.route.snapshot.paramMap.get('id') ?? '');
}
