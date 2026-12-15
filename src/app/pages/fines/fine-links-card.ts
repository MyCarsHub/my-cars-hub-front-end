import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageCard } from '../../components/core/page-card/page-card';
import { VehicleSummary } from '../../components/vehicles/vehicle-summary-chip/vehicle-summary-chip';
import { PersonNamePipe } from '../../pipes/person-name.pipe';
import { Fine } from '../../types/fine.types';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { dateTimeLabel, rentalPeriodLabel } from '../../utils/fine-display';

const LINK =
  'text-fg font-medium hover:underline underline-offset-4 rounded ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2';

/**
 * Resumo do detalhe (canvas "Multas: redesenho (15/12)", MultRedDetalhe): pares de rótulo e
 * valor numa grade calma, sem repetir o que os cartões do topo já dizem. Veículo, aluguel e
 * motorista são links brancos (sublinhados só no hover) para as próprias telas (FEAT-0596).
 */
@Component({
  selector: 'app-fine-links-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, PageCard, PersonNamePipe],
  host: { class: 'block' },
  template: `
    <app-page-card title="Resumo">
      <dl class="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-5" data-fine-summary>
        <div class="flex flex-col gap-1 min-w-0">
          <dt class="text-[13px] text-fg-subtle">Data da infração</dt>
          <dd class="text-[15px] font-medium text-fg tabular-nums">{{ infractionAt() }}</dd>
        </div>
        <div class="flex flex-col gap-1 min-w-0">
          <dt class="text-[13px] text-fg-subtle">Veículo</dt>
          <dd class="text-[15px]">
            <a data-link="vehicle" [routerLink]="['/veiculos', fine().vehicleId]" [class]="link">
              <span class="tabular-nums">{{ plate() }}</span>@if (vehicleModel()) { · {{ vehicleModel() }} }
            </a>
          </dd>
        </div>
        <div class="flex flex-col gap-1 min-w-0">
          <dt class="text-[13px] text-fg-subtle">Motorista</dt>
          <dd class="text-[15px]">
            @if (fine().driverId; as driverId) {
              <a data-link="driver" [routerLink]="['/motoristas', driverId]" [class]="link">
                {{ (driverName() | personName) || 'Abrir o motorista' }}
              </a>
            } @else {
              <span data-link="driver-none" class="font-medium text-fg-muted">Não informado</span>
            }
          </dd>
        </div>
        <div class="flex flex-col gap-1 min-w-0">
          <dt class="text-[13px] text-fg-subtle">Aluguel</dt>
          <dd class="text-[15px]">
            @if (fine().rental; as rental) {
              <a data-link="rental" [routerLink]="['/alugueis', rental.id]" [class]="link">
                Aluguel de {{ rentalPeriod() }}
              </a>
            } @else {
              <span data-link="rental-none" class="font-medium text-fg-muted">Sem aluguel ligado</span>
            }
          </dd>
        </div>
        @if (fine().infractionCode) {
          <div class="flex flex-col gap-1 min-w-0">
            <dt class="text-[13px] text-fg-subtle">Código</dt>
            <dd class="text-[15px] font-medium text-fg tabular-nums">{{ fine().infractionCode }}</dd>
          </div>
        }
        @if (fine().location) {
          <div class="flex flex-col gap-1 min-w-0 sm:col-span-2">
            <dt class="text-[13px] text-fg-subtle">Local</dt>
            <dd class="text-[15px] font-medium text-fg">{{ fine().location }}</dd>
          </div>
        }
        @if (fine().notes) {
          <div class="flex flex-col gap-1 min-w-0 sm:col-span-2 xl:col-span-3">
            <dt class="text-[13px] text-fg-subtle">Observações</dt>
            <dd class="text-[15px] text-fg-body whitespace-pre-wrap">{{ fine().notes }}</dd>
          </div>
        }
      </dl>
    </app-page-card>
  `,
})
export class FineLinksCard {
  readonly fine = input.required<Fine>();
  readonly vehicle = input<VehicleSummary | null>(null);
  readonly driverName = input<string | null>(null);

  protected readonly link = LINK;
  protected readonly infractionAt = computed(() => dateTimeLabel(this.fine().infractionDate));
  protected readonly plate = computed(() => formatPlate(this.vehicle()?.plate, { empty: 'Abrir o veículo' }));
  protected readonly vehicleModel = computed(() => {
    const v = this.vehicle();
    return v ? formatVehicleLabel(v.brand, v.model) : '';
  });
  protected readonly rentalPeriod = computed(() => {
    const r = this.fine().rental;
    return r ? rentalPeriodLabel(r) : '';
  });
}
