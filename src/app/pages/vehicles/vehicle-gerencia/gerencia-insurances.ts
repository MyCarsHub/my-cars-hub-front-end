import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { VehicleBackLink } from '../components/vehicle-back-link/vehicle-back-link';
import { map } from 'rxjs';
import { InsurancesList } from '../../insurances/insurances-list';

/**
 * Thin wrapper: renders the fleet-wide insurances list scoped to a single vehicle.
 */
@Component({
  selector: 'app-gerencia-insurances',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [VehicleBackLink, InsurancesList],
  template: `
    <!-- A volta leva o nome do carro (VdMultas, 19/12), como as outras sub-páginas. -->
    <app-vehicle-back-link [vehicleId]="vehicleId()" />
    @if (vehicleId(); as id) {
      <app-insurances-list [vehicleIdPrefilter]="id" />
    }
  `,
})
export class GerenciaInsurances {
  private readonly route = inject(ActivatedRoute);

  /**
   * Derivado de `paramMap`, não de `snapshot`: navegar da gerência de um veículo
   * para a de outro reusa esta instância (mesma configuração de rota), e o
   * snapshot lido no inicializador de campo congelaria o primeiro id — a lista
   * continuaria filtrada pelo veículo anterior.
   */
  protected readonly vehicleId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('id') ?? '')),
    { initialValue: '' },
  );
}
