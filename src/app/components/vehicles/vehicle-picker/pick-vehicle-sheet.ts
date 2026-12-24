import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';

import { OPEN_BLOCK_PARAM, type VehiclePickerFilter } from '../../../types/fleet-finance.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { BottomSheet } from '../../core/bottom-sheet/bottom-sheet';
import { VehiclePicker } from './vehicle-picker';

/**
 * "Adicionar financiamento" / "Adicionar seguro": which car? The contract itself is written in the
 * form of the car, which opens with that block (`block`) already open.
 */
@Component({
  selector: 'app-pick-vehicle-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, VehiclePicker],
  template: `
    <app-bottom-sheet [title]="title()" [subtitle]="subtitle()" (closed)="closed.emit()">
      <div class="pb-2">
        <app-vehicle-picker [filter]="filter()" [emptyText]="emptyText()" (picked)="open($event)" />
      </div>
    </app-bottom-sheet>
  `,
})
export class PickVehicleSheet {
  readonly title = input.required<string>();
  readonly subtitle = input.required<string>();
  readonly emptyText = input.required<string>();
  readonly filter = input.required<VehiclePickerFilter>();
  readonly block = input.required<string>();
  readonly closed = output<void>();

  private readonly router = inject(Router);

  protected open(vehicle: VehicleListItem): void {
    this.closed.emit();
    void this.router.navigate(['/veiculos', vehicle.id, 'editar'], {
      queryParams: { [OPEN_BLOCK_PARAM]: this.block() },
    });
  }
}
