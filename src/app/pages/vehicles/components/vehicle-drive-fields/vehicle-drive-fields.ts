import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { FieldBox } from '../../../../components/form-field/field-box';
import { FieldControl, FormField } from '../../../../components/form-field/form-field';
import {
  VEHICLE_FUEL_OPTIONS,
  VEHICLE_TRANSMISSION_OPTIONS,
  type VehicleFuel,
  type VehicleTransmission,
} from '../../../../types/vehicle.types';

/**
 * Combustível e câmbio do formulário de veículo (FEAT-0697). Host `contents`: cada select
 * ocupa a própria célula da grade do card, como os campos vizinhos.
 *
 * Câmbio é opcional; vazio = não informado. O PUT trata câmbio ausente como "manter o
 * gravado" e o back não apaga câmbio (FEAT-0695), então, com um valor gravado, a opção
 * vazia fica desabilitada: escolhê-la não apagaria nada e a tela mentiria.
 */
@Component({
  selector: 'app-vehicle-drive-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FormField, FieldControl, FieldBox],
  host: { class: 'contents' },
  template: `
    <app-form-field label="Combustível" controlId="veiculo-fuel" [control]="fuel()">
      <app-field-box select>
        <select appFieldControl [formControl]="fuel()" [class]="selectClass">
          <option value="">Selecione…</option>
          @for (opt of fuelOptions; track opt.value) {
            <option [value]="opt.value">{{ opt.label }}</option>
          }
        </select>
      </app-field-box>
    </app-form-field>

    <app-form-field
      label="Câmbio"
      controlId="veiculo-transmission"
      [control]="transmission()"
      [hint]="transmissionLocked() ? 'Pode ser trocado, mas não apagado.' : 'Opcional.'"
    >
      <app-field-box select>
        <select appFieldControl [formControl]="transmission()" [class]="selectClass">
          <option value="" [disabled]="transmissionLocked()">Não informado</option>
          @for (opt of transmissionOptions; track opt.value) {
            <option [value]="opt.value">{{ opt.label }}</option>
          }
        </select>
      </app-field-box>
    </app-form-field>
  `,
})
export class VehicleDriveFields {
  readonly fuel = input.required<FormControl<VehicleFuel | ''>>();
  readonly transmission = input.required<FormControl<VehicleTransmission | ''>>();
  /** Edição de um veículo com câmbio gravado: a opção vazia não apagaria o valor. */
  readonly transmissionLocked = input(false);

  protected readonly fuelOptions = VEHICLE_FUEL_OPTIONS;
  protected readonly transmissionOptions = VEHICLE_TRANSMISSION_OPTIONS;

  /** 48px e 16px (iOS não dá zoom). Hoje o fundo marca o campo; no visual novo, a borda. */
  protected readonly selectClass =
    'w-full min-h-12 rounded-xl bg-surface-muted px-4 text-base text-fg-body next:border ' +
    'focus:outline-none focus:ring-2 focus:ring-primary-600 transition-colors ' +
    'disabled:opacity-60 disabled:cursor-not-allowed';
}
