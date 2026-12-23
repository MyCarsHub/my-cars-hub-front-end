import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { formatBRL } from '../../types/dashboard.types';
import { LeftOut } from '../../types/owner-payout-edit.types';
import { leftOutReason, paymentsLabel } from '../../utils/payout-edit-view';
import { AlertBanner } from '../alert-banner/alert-banner';

/**
 * "Ficou de fora": aluguel recebido antes do dia em que o carro passou a contar para o
 * proprietário. Diz quanto, de qual carro e por quê, com o caminho para incluir.
 */
@Component({
  selector: 'app-payout-left-out',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AlertBanner],
  host: { class: 'block' },
  template: `
    @if (cars().length > 0) {
      <app-alert-banner variant="warning" data-left-out>
        <b class="block text-base font-semibold">Ficou de fora: {{ total() }} de aluguel</b>
        <ul class="mt-1 flex flex-col gap-2">
          @for (c of cars(); track c.vehicleId) {
            <li class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2" data-left-out-car>
              <span class="min-w-0 text-pretty">{{ c.reason }} <span class="tabular-nums">{{ c.amount }}</span></span>
              <button
                type="button"
                data-left-out-include
                [attr.aria-label]="'Incluir o aluguel do ' + c.plate"
                (click)="include.emit(c.vehicleId)"
                class="press shrink-0 min-h-11 px-4 rounded-xl bg-surface text-fg text-sm font-semibold
                       focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
              >Incluir</button>
            </li>
          }
        </ul>
      </app-alert-banner>
    }
  `,
})
export class PayoutLeftOut {
  readonly leftOut = input.required<LeftOut | null>();
  readonly ownerName = input.required<string>();
  /** O carro a incluir: o chamador abre "Desde quando conta?". */
  readonly include = output<string>();

  protected readonly total = computed(() => formatBRL(this.leftOut()?.totalCents ?? 0));
  protected readonly cars = computed(() =>
    (this.leftOut()?.cars ?? []).map((c) => ({
      vehicleId: c.vehicleId,
      plate: c.plate,
      reason: leftOutReason(c, this.ownerName()),
      amount: `São ${formatBRL(c.totalCents)} em ${paymentsLabel(c.payments)} antes disso.`,
    })),
  );
}
