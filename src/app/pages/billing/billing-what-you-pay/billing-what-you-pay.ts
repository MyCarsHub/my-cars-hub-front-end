import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ListGroup } from '../../../components/core/list-group/list-group';
import { BillingSummary } from '../../../types/billing.types';
import { chargeRows, chargeTotal } from '../billing-charges';
import { ChargeLineRows, ChargeTotalLine } from '../charge-lines/charge-lines';

/**
 * "O que você paga" (FEAT-0598): tudo o que a empresa paga ao MyCarsHub, item por item (plano,
 * bônus, extras de multas, consultas avulsas, desconto) e o total da próxima cobrança. Sem linha
 * do servidor (sem plano, parceiro, servidor antigo) o card não aparece. As linhas e o total são
 * os mesmos do cartão do painel (`charge-lines`).
 */
@Component({
  selector: 'app-billing-what-you-pay',
  imports: [ListGroup, ChargeLineRows, ChargeTotalLine],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    @if (rows().length) {
      <app-list-group heading="O que você paga" data-testid="what-you-pay">
        <app-charge-line-rows [rows]="rows()" />
        @if (total(); as t) {
          <app-charge-total [total]="t" />
        }
      </app-list-group>
    }
  `,
})
export class BillingWhatYouPay {
  readonly summary = input<BillingSummary | null>(null);

  protected readonly rows = computed(() => chargeRows(this.summary()));
  protected readonly total = computed(() => chargeTotal(this.summary()));
}
