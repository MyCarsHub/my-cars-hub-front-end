import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { Icon } from '../../core/icon/icon';
import { VehicleThumb, type VehicleThumbSource } from '../vehicle-thumb/vehicle-thumb';

/** O carro de um registro já salvo, travado: foto, placa, modelo e o cadeado. Peça só do visual novo. */
@Component({
  selector: 'app-locked-vehicle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, VehicleThumb],
  host: { class: 'flex items-center gap-3', 'data-field': 'vehicle-readonly' },
  template: `
    @if (vehicle(); as v) { <app-vehicle-thumb class="h-14! w-18! flex-none" sizes="72px" [vehicle]="v" /> }
    <p class="min-w-0 flex-1 text-sm text-fg-muted">
      <span class="block text-base text-fg tabular-nums">{{ plate() }}</span>
      <span class="block truncate">{{ model() }}</span>Não muda aqui
    </p>
    <span class="grid size-9 flex-none place-items-center rounded-full bg-surface-strong text-fg"><app-icon name="lock" [size]="20" /></span>
  `,
})
export class LockedVehicle {
  readonly vehicle = input<(VehicleThumbSource & { plate: string; brand: string; model: string }) | null>(null);

  protected readonly plate = computed(() => formatPlate(this.vehicle()?.plate, { empty: 'Veículo' }));
  protected readonly model = computed(() => {
    const v = this.vehicle();
    return v ? formatVehicleLabel(v.brand, v.model) : '';
  });
}
