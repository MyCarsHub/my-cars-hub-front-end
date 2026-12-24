import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { BrlPipe } from '../../../pipes/brl.pipe';
import type { InsuranceDetail } from '../../../types/insurance.types';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { fullDate } from '../../../utils/owners-view';
import { INSURANCE_COVERAGE_LABELS, INSURANCE_PAYMENT_METHOD_LABELS } from '../../../utils/status-maps';

/** "Apólice", na coluna do lado do detalhe do seguro (visual novo). */
@Component({
  selector: 'app-insurance-facts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [KvList, ListGroup],
  host: { class: 'block' },
  template: `
    <app-list-group heading="Apólice" headInside flushTop data-card="policy">
      <dl appKvList dense>
        @for (fact of facts(); track fact.label) {
          <div><dt>{{ fact.label }}</dt><dd class="tabular-nums wrap-anywhere">{{ fact.value }}</dd></div>
        }
      </dl>
    </app-list-group>
  `,
})
export class InsuranceFacts {
  readonly insurance = input.required<InsuranceDetail>();

  protected readonly facts = computed(() => {
    const i = this.insurance();
    const money = (cents: number | null) => (cents == null ? '—' : new BrlPipe().transform(cents));
    const method = i.paymentMethod;
    return [
      { label: 'Número', value: i.policyNumber },
      { label: 'Cobertura', value: INSURANCE_COVERAGE_LABELS[i.coverageType] ?? i.coverageType },
      { label: 'Prêmio', value: money(i.premiumAmount) },
      { label: 'Franquia', value: money(i.deductibleAmount) },
      { label: 'Início da vigência', value: fullDate(i.startDate) },
      { label: 'Fim da vigência', value: fullDate(i.endDate) },
      {
        label: 'Forma de pagamento',
        value: method ? (INSURANCE_PAYMENT_METHOD_LABELS[method] ?? i.paymentMethodLabel ?? '—') : '—',
      },
      ...(i.cancelledDate ? [{ label: 'Cancelada em', value: fullDate(i.cancelledDate) }] : []),
    ];
  });
}

/** O que vem depois do documento: as observações e o atalho do carro. */
@Component({
  selector: 'app-insurance-side',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, ListChevron, ListGroup, ListRow, RouterLink],
  host: { class: 'block space-y-stack' },
  template: `
    @let i = insurance();
    @if (i.notes) {
      <app-list-group heading="Observações" headInside flushTop data-card="notes">
        <p class="px-card py-1 text-base whitespace-pre-line text-pretty text-fg-muted wrap-anywhere">{{ i.notes }}</p>
      </app-list-group>
    }
    <app-list-group data-card="vehicle">
      <a appListRow data-link="vehicle" [routerLink]="['/veiculos', i.vehicleId]">
        <span class="tile"><app-icon name="car" [size]="20" /></span>
        <span class="t"><b class="tabular-nums">{{ plate() }}</b><small>{{ model() }}</small></span>
        <app-list-chevron />
      </a>
    </app-list-group>
  `,
})
export class InsuranceSide {
  readonly insurance = input.required<InsuranceDetail>();
  protected readonly plate = computed(() => formatPlate(this.insurance().vehiclePlate));
  protected readonly model = computed(() =>
    formatVehicleLabel(this.insurance().vehicleBrand, this.insurance().vehicleModel),
  );
}
