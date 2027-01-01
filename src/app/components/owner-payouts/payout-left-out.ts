import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { formatBRL } from '../../types/dashboard.types';
import { LeftOut } from '../../types/owner-payout-edit.types';
import { firstName } from '../../utils/payout-edit-view';
import { dayMonth } from '../../utils/payout-periods';
import { formatPlate } from '../../utils/display-format';
import { Button } from '../core/button/button';
import { Icon } from '../core/icon/icon';
import { PaintedCard } from '../core/painted-card/painted-card';

/**
 * "Ficou de fora": aluguel recebido antes do dia em que o carro passou a contar para o
 * proprietário. Diz quanto, de qual carro e por quê, com o caminho para incluir.
 */
@Component({
  selector: 'app-payout-left-out',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Icon, PaintedCard],
  host: { class: 'block' },
  template: `
    @if (cars().length > 0) {
      <app-painted-card tone="blue" data-left-out>
        <ul class="flex flex-col gap-5">
          @for (c of cars(); track c.vehicleId) {
            <li class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3" data-left-out-car>
              <span class="grid size-11 place-items-center rounded-full bg-black text-white" aria-hidden="true">
                <app-icon name="money" [size]="20" />
              </span>
              <div class="text-pretty tabular-nums">
                <h2 class="text-lg leading-snug font-normal">
                  <b class="font-semibold">{{ c.total }}</b> recebidos antes de {{ c.since }} ficaram fora deste repasse
                </h2>
                <p class="mt-1 text-base">{{ c.why }}</p>
              </div>
              @if (!readOnly()) {
                <button
                  type="button"
                  appButton="black"
                  class="mt-4 max-lg:col-span-2 lg:col-start-2 lg:justify-self-start"
                  data-left-out-include
                  [attr.aria-label]="'Incluir o aluguel do ' + c.plate"
                  (click)="include.emit(c.vehicleId)"
                ><app-icon name="plus" [size]="20" />Incluir</button>
              }
            </li>
          }
        </ul>
      </app-painted-card>
    }
  `,
})
export class PayoutLeftOut {
  readonly leftOut = input.required<LeftOut | null>();
  readonly ownerName = input.required<string>();
  /** Quem só vê repasses lê o que ficou de fora, sem o botão de incluir. */
  readonly readOnly = input(false);
  /** O carro a incluir: o chamador abre "Desde quando conta?". */
  readonly include = output<string>();

  protected readonly cars = computed(() =>
    (this.leftOut()?.cars ?? []).map((c) => {
      const plate = formatPlate(c.plate);
      const since = dayMonth(c.since);
      return {
        vehicleId: c.vehicleId,
        plate,
        total: formatBRL(c.totalCents),
        since,
        why: `O ${plate} só conta para ${firstName(this.ownerName())} desde ${since}.`,
      };
    }),
  );
}
