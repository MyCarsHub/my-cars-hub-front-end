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
      class="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-3 lg:gap-x-6 items-start"
    >
      <div class="flex flex-col gap-3">
        <div class="flex flex-col gap-3.5 rounded-2xl bg-surface p-3">
          <span
            class="h-44 rounded-xl bg-surface-sunken dark:bg-placeholder-fill animate-pulse motion-reduce:animate-none"
          ></span>
          <span
            class="h-6 w-[70%] rounded-lg bg-surface-sunken dark:bg-placeholder-fill animate-pulse motion-reduce:animate-none"
          ></span>
          <span
            class="h-4 w-1/2 rounded-lg bg-surface-sunken dark:bg-placeholder-fill animate-pulse motion-reduce:animate-none"
          ></span>
          <span class="grid grid-cols-4 gap-2.5">
            @for (cell of [1, 2, 3, 4]; track $index) {
              <span
                class="h-[52px] rounded-lg bg-surface-sunken dark:bg-placeholder-fill animate-pulse motion-reduce:animate-none"
              ></span>
            }
          </span>
        </div>
        <span
          class="h-24 rounded-2xl bg-surface-sunken dark:bg-placeholder-fill animate-pulse motion-reduce:animate-none"
        ></span>
      </div>
      <div class="flex flex-col gap-3 rounded-2xl bg-surface px-4 py-3.5">
        @for (cell of [1, 2, 3]; track $index) {
          <span
            class="h-[34px] rounded-lg bg-surface-sunken dark:bg-placeholder-fill animate-pulse motion-reduce:animate-none"
          ></span>
        }
      </div>
    </div>
  `,
})
export class VehicleDetailSkeleton {}
