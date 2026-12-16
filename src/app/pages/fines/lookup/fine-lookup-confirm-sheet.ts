import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { BottomSheet } from '../../../components/core/bottom-sheet/bottom-sheet';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { FineLookupFrequency, FineLookupSettings } from '../../../types/fine-lookup-settings.types';
import { brlFromCents } from '../../../utils/fine-display';
import {
  LOOKUPS_PER_MONTH,
  estimateVehicles,
  monthlyTotalCents,
  unitPrice,
  vehiclesLabel,
} from './fine-lookup-pricing-copy';
import { FREQUENCY_NAME } from './fine-lookup-copy';

/** Quando a busca paga entra na fatura: no fechamento do mês, só dos veículos conferidos. */
export const CONFIRM_BILLING_NOTE =
  'No fechamento do mês, na fatura da assinatura. Só entram os veículos conferidos.';

/**
 * Confirmação antes de ligar ou trocar a frequência da busca de multas: quantos veículos,
 * buscas por mês, preço por busca, total do mês e quando cobra. Só a confirmação grava.
 */
@Component({
  selector: 'app-fine-lookup-confirm-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, KvList],
  styles: `
    [appKvList] dt small { display: block; font-size: 14px; color: var(--color-fg-subtle); margin-top: 2px; }
  `,
  template: `
    <app-bottom-sheet
      #sheetRef
      [title]="'Ligar a busca ' + name().toLowerCase() + '?'"
      subtitle="Confira o que vai ser cobrado antes de ativar."
      [busy]="busy()"
      (closed)="closed.emit()"
    >
      <dl appKvList flush data-confirm-rows>
        @if (vehicles(); as n) {
          <div>
            <dt>Veículos incluídos</dt>
            <dd data-confirm-vehicles>{{ n }}</dd>
          </div>
        }
        <div>
          <dt>Buscas por mês</dt>
          <dd data-confirm-lookups>{{ lookups() }}</dd>
        </div>
        @if (unit(); as u) {
          <div>
            <dt>Preço por veículo</dt>
            <dd data-confirm-unit>{{ u }}</dd>
          </div>
        }
        @if (total(); as t) {
          <div>
            <dt>Total por mês<small>{{ basis() }}</small></dt>
            <dd data-confirm-total>{{ t }}</dd>
          </div>
        }
        <div>
          <dt>Quando cobra</dt>
          <dd data-confirm-billing>{{ billing }}</dd>
        </div>
      </dl>

      <div sheetFooter class="flex flex-col-reverse gap-2 pt-2 lg:flex-row lg:justify-end lg:gap-3">
        <button
          type="button"
          class="inline-flex items-center justify-center min-h-[48px] px-5 rounded-xl border border-edge text-sm
                 font-semibold text-fg-soft hover:bg-surface-muted focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-primary-400 disabled:opacity-60"
          [disabled]="busy()"
          (click)="sheetRef.requestClose()"
        >Cancelar</button>
        <button
          type="button"
          data-confirm-activate
          class="inline-flex items-center justify-center min-h-[48px] px-5 rounded-xl bg-primary-500
                 hover:bg-primary-600 text-white text-sm font-semibold focus:outline-none
                 focus-visible:ring-2 focus-visible:ring-primary-400 disabled:opacity-60"
          [disabled]="busy()"
          [attr.aria-busy]="busy() ? 'true' : null"
          (click)="confirmed.emit()"
        >{{ busy() ? 'Salvando…' : 'Ativar a busca' }}</button>
      </div>
    </app-bottom-sheet>
  `,
})
export class FineLookupConfirmSheet {
  readonly settings = input.required<FineLookupSettings>();
  readonly frequency = input.required<FineLookupFrequency>();
  readonly busy = input(false);
  readonly confirmed = output<void>();
  readonly closed = output<void>();

  protected readonly billing = CONFIRM_BILLING_NOTE;
  protected readonly name = computed(() => FREQUENCY_NAME[this.frequency()]);
  protected readonly lookups = computed(() => LOOKUPS_PER_MONTH[this.frequency()]);

  protected readonly vehicles = computed(() => {
    const n = estimateVehicles(this.settings());
    return n === null ? null : vehiclesLabel(n);
  });
  private readonly count = computed(() => estimateVehicles(this.settings()));

  protected readonly unit = computed(() => {
    const u = unitPrice(this.settings(), this.frequency());
    return u === null ? null : `${brlFromCents(u)} por busca`;
  });

  protected readonly total = computed(() => {
    const t = monthlyTotalCents(this.settings(), this.frequency());
    return t === null ? null : brlFromCents(t);
  });

  protected readonly basis = computed(() => {
    const n = this.count();
    return n === null ? '' : `Estimativa com ${vehiclesLabel(n)}`;
  });
}
