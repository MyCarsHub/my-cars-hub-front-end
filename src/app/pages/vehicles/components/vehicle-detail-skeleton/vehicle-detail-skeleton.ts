import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { UiNext } from '../../../../services/ui-next.service';

/**
 * Carregando o veículo (VdEstados, 19/12): esqueleto com a forma da página, não "Carregando…".
 * Herói, cartão pintado e "Precisa de atenção"; com movimento reduzido, fica parado.
 */
@Component({
  selector: 'app-vehicle-detail-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (next()) {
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
    } @else {
      <div
        role="status"
        aria-label="Carregando o veículo"
        data-vehicle-skeleton
        class="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-3 lg:gap-x-6 items-start"
      >
        <div class="flex flex-col gap-3">
          <div class="flex flex-col gap-3.5 rounded-2xl bg-surface p-3">
            <span
              class="h-44 rounded-xl bg-placeholder-fill animate-pulse motion-reduce:animate-none"
            ></span>
            <span
              class="h-6 w-[70%] rounded-lg bg-placeholder-fill animate-pulse motion-reduce:animate-none"
            ></span>
            <span
              class="h-4 w-1/2 rounded-lg bg-placeholder-fill animate-pulse motion-reduce:animate-none"
            ></span>
            <span class="grid grid-cols-4 gap-2.5">
              @for (cell of [1, 2, 3, 4]; track $index) {
                <span
                  class="h-[52px] rounded-lg bg-placeholder-fill animate-pulse motion-reduce:animate-none"
                ></span>
              }
            </span>
          </div>
          <span
            class="h-24 rounded-2xl bg-placeholder-fill animate-pulse motion-reduce:animate-none"
          ></span>
        </div>
        <div class="flex flex-col gap-3 rounded-2xl bg-surface px-4 py-3.5">
          @for (cell of [1, 2, 3]; track $index) {
            <span
              class="h-[34px] rounded-lg bg-placeholder-fill animate-pulse motion-reduce:animate-none"
            ></span>
          }
        </div>
      </div>
    }
  `,
})
export class VehicleDetailSkeleton {
  protected readonly next = inject(UiNext).on;
}
