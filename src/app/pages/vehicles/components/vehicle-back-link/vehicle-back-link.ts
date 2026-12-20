import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { BackLink } from '../../../../components/core/back-link/back-link';
import { ApiErrorService } from '../../../../services/api-error.service';
import { VehiclesService } from '../../../../services/vehicles.service';
import { formatPlate, formatVehicleLabel } from '../../../../utils/display-format';

/**
 * A volta das sub-páginas do carro (VdMultas, 19/12): leva o carro e a placa, não "Voltar à
 * gerência". Lê o carro sozinho; sem resposta, diz "Veículo" e continua levando à página dele.
 */
@Component({
  selector: 'app-vehicle-back-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BackLink],
  host: { class: 'block' },
  template: `
    <app-back-link
      placement="top"
      [link]="['/veiculos', vehicleId()]"
      [label]="label()"
      data-back
    />
  `,
})
export class VehicleBackLink {
  private readonly vehicles = inject(VehiclesService);
  private readonly apiErrors = inject(ApiErrorService);
  private readonly destroyRef = inject(DestroyRef);

  readonly vehicleId = input.required<string>();

  private readonly name = signal<string | null>(null);
  /** Outro carro na mesma instância: a leitura do anterior não chega por último. */
  private read: Subscription | null = null;
  protected readonly label = computed(() => this.name() ?? 'Veículo');

  constructor() {
    effect(() => {
      const id = this.vehicleId();
      untracked(() => this.load(id));
    });
  }

  private load(id: string): void {
    this.name.set(null);
    this.read?.unsubscribe();
    if (!id) return;
    this.read = this.vehicles
      .getOne(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (v) =>
          this.name.set(`${formatVehicleLabel(v.brand, v.model)} · ${formatPlate(v.plate)}`),
        // O nome é enfeite da volta: sem ele, "Veículo" leva ao mesmo lugar.
        error: (err: unknown) => this.apiErrors.claim(err),
      });
  }
}
