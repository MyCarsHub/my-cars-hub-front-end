import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';

import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { Button } from '../../../components/core/button/button';
import { FieldControl, FormField } from '../../../components/form-field/form-field';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { formatModel, formatPlate } from '../../../utils/display-format';
import { INSPECTIONS_ROOT } from '../driver/driver-inspection-guide';

/**
 * The company's way to photograph a car now: which car, and then the capture, which only opens with
 * one (`?vehicleId=`).
 */
@Component({
  selector: 'app-start-inspection-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, FieldControl, FormField],
  template: `
    <app-bottom-sheet title="Nova vistoria" [busy]="opening()" (closed)="closed.emit()">
      <app-form-field label="Qual carro você vai vistoriar agora?" [error]="error()">
        <select
          appFieldControl
          data-start-vehicle
          class="w-full min-h-[44px] rounded-xl border bg-surface px-3 text-base text-fg-body
                 focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-primary-400"
          (change)="choose($any($event.target).value)"
        >
          <option value="">Escolha o carro</option>
          @for (car of cars(); track car.id) {
            <option [value]="car.id" [selected]="car.id === chosen()">{{ name(car) }}</option>
          }
        </select>
      </app-form-field>
      <button
        sheetFooter
        type="button"
        appButton
        data-start-confirm
        class="w-full"
        [disabled]="opening()"
        (click)="start()"
      >
        Começar vistoria
      </button>
    </app-bottom-sheet>
  `,
})
export class StartInspectionSheet {
  readonly cars = input.required<readonly VehicleListItem[]>();
  readonly closed = output<void>();

  private readonly router = inject(Router);
  private readonly root = inject(INSPECTIONS_ROOT);

  protected readonly chosen = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly opening = signal(false);

  protected name(car: VehicleListItem): string {
    return [formatPlate(car.plate), formatModel(car.model)].filter(Boolean).join(', ');
  }

  protected choose(id: string): void {
    this.chosen.set(id);
    this.error.set(null);
  }

  protected async start(): Promise<void> {
    if (this.opening()) return;
    const vehicleId = this.chosen();
    if (!vehicleId) {
      this.error.set('Escolha o carro que você vai vistoriar.');
      return;
    }
    this.opening.set(true);
    const opened = await this.router
      .navigate([this.root, 'nova'], { queryParams: { vehicleId } })
      .catch(() => false);
    if (opened) return;
    this.opening.set(false);
    this.error.set('Não foi possível abrir a tela de vistoria.');
  }
}
