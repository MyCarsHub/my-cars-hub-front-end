import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PlateChip } from '../../../../components/core/plate-chip/plate-chip';
import { StatusChip } from '../../../../components/core/status-chip/status-chip';
import type { Vehicle } from '../../../../types/vehicle.types';
import { formatVehicleLabel } from '../../../../utils/display-format';
import { vehicleStatusMeta } from '../../../../utils/status-maps';

/**
 * O carro com o ano (o `h1` da página), a placa e o status. Mora no cartão do herói no celular
 * (VdCel) e no cabeçalho da página no computador (VdDesk); quem usa esconde um dos dois por
 * breakpoint, então só um `h1` fica visível e na árvore de acessibilidade.
 */
@Component({
  selector: 'app-vehicle-title',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PlateChip, StatusChip],
  host: { class: 'min-w-0' },
  template: `
    <h1
      [class]="
        place() === 'header'
          ? 'text-3xl font-bold tracking-tight text-fg [overflow-wrap:anywhere]'
          : 'text-2xl font-bold leading-tight tracking-tight text-fg [overflow-wrap:anywhere]'
      "
    >
      {{ name() }} <span class="font-semibold text-fg-muted">{{ vehicle().yearModel }}</span>
    </h1>
    <div class="flex flex-wrap items-center gap-2">
      <app-plate-chip [plate]="vehicle().plate" />
      <app-status-chip data-vehicle-status [colorClass]="status().chip">{{
        status().label
      }}</app-status-chip>
      @if (sold()) {
        <app-status-chip colorClass="bg-neutral-800 dark:bg-neutral-700 text-white"
          >Vendido</app-status-chip
        >
      }
    </div>
  `,
})
export class VehicleTitle {
  readonly vehicle = input.required<Vehicle>();
  readonly sold = input(false);
  /** `card`: no herói do celular (24px); `header`: no cabeçalho do computador (30px). */
  readonly place = input<'card' | 'header'>('card');

  protected readonly name = computed(() =>
    formatVehicleLabel(this.vehicle().brand, this.vehicle().model),
  );
  protected readonly status = computed(() => vehicleStatusMeta(this.vehicle().status));
}
