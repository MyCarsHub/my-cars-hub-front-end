import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { VehicleThumb } from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { EXPENSE_PAID_BY_LABELS, paidByOrDefault } from '../../../types/expense-paid-by.types';
import { INCIDENT_FAULT_PARTY_META, type VehicleIncident } from '../../../types/vehicle-incident.types';
import type { Vehicle } from '../../../types/vehicle.types';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { formatPhoneDisplay } from '../../../utils/phone-mask';
import { fullDate } from '../../../utils/owners-view';
import { formatKm } from '../../inspections/inspection-view';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { IncidentDocumentsCard } from '../incident-documents-card';
import { incidentRights } from '../incident-rights';

/** "07/12/2026, às 12:00": a hora é a do registro, sem passar por fuso. */
export function incidentMoment(iso: string): string {
  return iso.length >= 16 ? `${fullDate(iso)}, às ${iso.slice(11, 16)}` : fullDate(iso);
}

/**
 * O detalhe do sinistro no visual novo, abaixo das duas situações: os números, o que aconteceu, os
 * anexos e, ao lado, os custos, o terceiro e o carro. Todo valor é o que o servidor calculou.
 */
@Component({
  selector: 'app-incident-detail-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrlPipe, Icon, IncidentDocumentsCard, KpiCard, KvList, ListChevron, ListGroup, ListRow, RouterLink, VehicleThumb],
  host: { class: 'block space-y-stack' },
  template: `
    @let i = incident();
    @if (can.seesValues()) {
    <div class="grid grid-cols-2 gap-stack xl:grid-cols-4" data-card="figures">
      <div app-kpi-card data-kpi="estimated" label="Custo estimado" icon="wrench" placeholder="dash" numberFormat="brl-cents"
        detail="Orçamento inicial" [value]="i.estimatedCostCents" [stagger]="0"></div>
      <div app-kpi-card data-kpi="deductible" label="Franquia" icon="shield" placeholder="dash" numberFormat="brl-cents"
        [detail]="i.deductibleCents === null ? 'Não informada' : 'Valor deste sinistro'" [value]="i.deductibleCents" [stagger]="1"></div>
      <div app-kpi-card data-kpi="indemnified" label="Indenizado" icon="money" placeholder="dash" numberFormat="brl-cents"
        [detail]="indemnity()" [value]="i.indemnifiedAmountCents" [stagger]="2"></div>
      <div app-kpi-card data-kpi="net" variant="light" [plainIcon]="true" [label]="i.resolvedAt ? 'Prejuízo' : 'Prejuízo até agora'" icon="alert"
        placeholder="dash" numberFormat="brl-cents" [detail]="loss()" [value]="i.netCostCents" [stagger]="3"></div>
    </div>
    }

    <div class="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
      <div class="min-w-0 space-y-stack">
        <app-list-group heading="O que aconteceu" headInside flushTop data-card="event">
          <p class="px-card pb-3 text-base whitespace-pre-line text-pretty text-fg">{{ i.description }}</p>
          <dl appKvList dense>
            @for (fact of facts(); track fact.label) {
              <div><dt class="shrink-0! whitespace-nowrap">{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
            }
          </dl>
        </app-list-group>

        <app-incident-documents-card [incidentId]="i.id" />
      </div>

      <div class="grid min-w-0 items-start gap-stack md:max-lg:grid-cols-2">
        <app-list-group [heading]="can.seesValues() ? 'Custos' : 'Seguro'" headInside flushTop data-card="costs">
          <dl appKvList dense>
            @if (can.seesValues()) {
            <div>
              <dt>Custo real</dt>
              <dd class="whitespace-nowrap">@if (i.actualCostCents !== null) {{{ i.actualCostCents | brl }}} @else {Ao encerrar}</dd>
            </div>
            }
            <div><dt>Quem pagou</dt><dd>{{ payer() }}</dd></div>
            <div><dt>Nº na seguradora</dt><dd>{{ i.insuranceClaimNumber || 'Não informado' }}</dd></div>
          </dl>
        </app-list-group>

        <!-- Dado pessoal de terceiro. Só aqui, nunca na listagem. -->
        @if (third().length) {
          <app-list-group heading="Terceiro envolvido" headInside flushTop data-card="third">
            <dl appKvList dense>
              @for (fact of third(); track fact.label) {
                <div><dt class="shrink-0! whitespace-nowrap">{{ fact.label }}</dt><dd class="tabular-nums">{{ fact.value }}</dd></div>
              }
            </dl>
            <p class="px-card py-2 text-sm text-pretty text-fg-muted">Use só para acionar o seguro e apurar o sinistro.</p>
          </app-list-group>
        }

        @if (i.notes) {
          <app-list-group heading="Notas internas" headInside flushTop data-card="notes">
            <p class="px-card pb-2 text-base whitespace-pre-line text-pretty text-fg">{{ i.notes }}</p>
          </app-list-group>
        }

        <app-list-group data-card="vehicle">
          <a appListRow data-link="vehicle" [routerLink]="['/veiculos', i.vehicleId]">
            @if (vehicle(); as v) { <app-vehicle-thumb class="h-12! w-15! flex-none" sizes="60px" [vehicle]="v" /> }
            @else { <span class="tile"><app-icon name="car" [size]="20" /></span> }
            <span class="t"><b class="tabular-nums">{{ plate() }}</b>@if (model()) { <small>{{ model() }}</small> }</span>
            <app-list-chevron />
          </a>
        </app-list-group>
      </div>
    </div>
  `,
})
export class IncidentDetailBoard {
  protected readonly can = incidentRights();
  readonly incident = input.required<VehicleIncident>();
  readonly vehicle = input<Vehicle | null>(null);
  readonly driverName = input<string | null>(null);

  protected readonly facts = computed(() => {
    const i = this.incident();
    return [
      { label: 'Tipo', value: i.incidentTypeLabel },
      { label: 'Quando', value: incidentMoment(i.occurredAt) },
      { label: 'Local', value: i.location || 'Não informado' },
      { label: 'Quem responde', value: INCIDENT_FAULT_PARTY_META[i.atFaultParty] },
      { label: 'Motorista', value: formatPersonName(this.driverName()) || 'Não informado' },
      { label: 'Encerrado em', value: i.resolvedAt ? incidentMoment(i.resolvedAt) : 'Ainda aberto' },
    ];
  });

  protected readonly third = computed(() => {
    const i = this.incident();
    if (!(i.thirdPartyName || i.thirdPartyDocument || i.thirdPartyPhone || i.thirdPartyPlate)) return [];
    return [
      { label: 'Nome', value: formatPersonName(i.thirdPartyName) || 'Não informado' },
      { label: 'Documento', value: i.thirdPartyDocument || 'Não informado' },
      { label: 'Telefone', value: formatPhoneDisplay(i.thirdPartyPhone) || 'Não informado' },
      { label: 'Placa', value: formatPlate(i.thirdPartyPlate, { empty: 'Não informada' }) },
    ];
  });

  protected readonly payer = computed(() => EXPENSE_PAID_BY_LABELS[paidByOrDefault(this.incident().paidBy)]);
  protected readonly indemnity = computed(() => {
    const { indemnifiedAmountCents, insuranceStatus } = this.incident();
    if (indemnifiedAmountCents !== null) return 'Pago pela seguradora';
    if (insuranceStatus === 'NOT_FILED') return 'Seguro não acionado';
    return insuranceStatus === 'DENIED' ? 'Seguro negado' : 'Aguarda a seguradora';
  });
  protected readonly loss = computed(() => {
    const i = this.incident();
    if (i.actualCostCents === null) return 'Falta o custo real';
    return i.indemnifiedAmountCents ? 'Já com a indenização' : 'Sem indenização';
  });

  protected readonly plate = computed(() => formatPlate(this.vehicle()?.plate, { empty: 'Abrir o veículo' }));
  protected readonly model = computed(() => {
    const v = this.vehicle();
    return v ? [formatVehicleLabel(v.brand, v.model), formatKm(v.hodometer)].filter(Boolean).join(', ') : '';
  });
}
