import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { UiNext } from '../../services/ui-next.service';
import { formatBRL } from '../../types/dashboard.types';
import { LeftOut } from '../../types/owner-payout-edit.types';
import { firstName, leftOutReason, paymentsLabel } from '../../utils/payout-edit-view';
import { dayMonth } from '../../utils/payout-periods';
import { formatPlate } from '../../utils/display-format';
import { AlertBanner } from '../alert-banner/alert-banner';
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
  imports: [AlertBanner, Button, Icon, PaintedCard],
  host: { class: 'block' },
  template: `
    @if (next() && cars().length > 0) {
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
    } @else if (cars().length > 0) {
      <app-alert-banner variant="warning" data-left-out>
        <b class="block text-base font-semibold">Ficou de fora: {{ total() }} de aluguel</b>
        <ul class="mt-1 flex flex-col gap-2">
          @for (c of cars(); track c.vehicleId) {
            <li class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2" data-left-out-car>
              <span class="min-w-0 text-pretty">{{ c.reason }} <span class="tabular-nums">{{ c.amount }}</span></span>
              @if (!readOnly()) {
                <button
                  type="button"
                  data-left-out-include
                  [attr.aria-label]="'Incluir o aluguel do ' + c.plate"
                  (click)="include.emit(c.vehicleId)"
                  class="press shrink-0 min-h-11 px-4 rounded-xl bg-surface text-fg text-sm font-semibold
                         focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
                >Incluir</button>
              }
            </li>
          }
        </ul>
      </app-alert-banner>
    }
  `,
})
export class PayoutLeftOut {
  protected readonly next = inject(UiNext).on;
  readonly leftOut = input.required<LeftOut | null>();
  readonly ownerName = input.required<string>();
  /** Quem só vê repasses lê o que ficou de fora, sem o botão de incluir. */
  readonly readOnly = input(false);
  /** O carro a incluir: o chamador abre "Desde quando conta?". */
  readonly include = output<string>();

  protected readonly total = computed(() => formatBRL(this.leftOut()?.totalCents ?? 0));
  protected readonly cars = computed(() =>
    (this.leftOut()?.cars ?? []).map((c) => ({
      vehicleId: c.vehicleId,
      plate: this.next() ? formatPlate(c.plate) : c.plate,
      total: formatBRL(c.totalCents),
      since: dayMonth(c.since),
      why: `O ${formatPlate(c.plate)} só conta para ${firstName(this.ownerName())} desde ${dayMonth(c.since)}.`,
      reason: leftOutReason(c, this.ownerName()),
      amount: `São ${formatBRL(c.totalCents)} em ${paymentsLabel(c.payments)} antes disso.`,
    })),
  );
}
