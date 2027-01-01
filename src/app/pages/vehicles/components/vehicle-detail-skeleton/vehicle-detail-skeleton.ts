import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Carregando o veículo (VdEstados, 19/12): esqueleto com a forma da página, não "Carregando…".
 * Herói, cartão pintado e "Precisa de atenção"; com movimento reduzido, fica parado.
 */
@Component({
  selector: 'app-vehicle-detail-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div
      role="status"
      aria-label="Carregando o veículo"
      data-vehicle-skeleton
      class="@container flex flex-col gap-stack animate-pulse motion-reduce:animate-none"
    >
      <div class="grid grid-cols-1 gap-stack @xl:grid-cols-2">
        <div class="flex flex-col overflow-hidden rounded-card bg-surface">
          <span class="h-54 lg:h-63 bg-placeholder-fill"></span>
          <span class="grid grid-cols-2 gap-5 p-card">
            @for (cell of [1, 2, 3, 4]; track $index) {
              <span class="h-11 rounded-inner bg-placeholder-fill"></span>
            }
          </span>
        </div>
        <span class="min-h-64 rounded-card bg-placeholder-fill"></span>
      </div>
      <div class="grid grid-cols-1 gap-stack @xl:grid-cols-2">
        @for (group of [1, 2]; track $index) {
          <div class="flex flex-col gap-3">
            <span class="h-5 w-36 rounded-inner bg-placeholder-fill"></span>
            <span class="flex flex-col gap-4 rounded-card bg-surface p-card">
              @for (cell of [1, 2, 3]; track $index) {
                <span class="h-11 rounded-inner bg-placeholder-fill"></span>
              }
            </span>
          </div>
        }
      </div>
    </div>
  `,
})
export class VehicleDetailSkeleton {}
