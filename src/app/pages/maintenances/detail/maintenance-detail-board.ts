import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { SheetAmount } from '../../../components/core/sheet-amount/sheet-amount';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { VehicleThumb } from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { BrlPipe } from '../../../pipes/brl.pipe';
import { AccessService } from '../../../services/access.service';
import { EXPENSE_PAID_BY_LABELS, paidByOrDefault } from '../../../types/expense-paid-by.types';
import type { Maintenance } from '../../../types/maintenance.types';
import type { Vehicle } from '../../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { fullDate } from '../../../utils/owners-view';
import { titleMayCut } from '../../../utils/title-size';
import { formatKm } from '../../inspections/inspection-view';
import { formatQuantity } from '../maintenance-cost';
import { MaintenanceDocumentsCard } from '../maintenance-documents-card';
import { maintenanceTypeName } from '../maintenance-words';

/**
 * O detalhe da manutenção no visual novo: a conta e os documentos; ao lado, o serviço, o próximo,
 * as observações e o carro. Os valores são os que o servidor gravou. A página carrega e age.
 */
@Component({
  selector: 'app-maintenance-detail-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BrlPipe, Icon, KvList, ListChevron, ListGroup, ListRow, MaintenanceDocumentsCard, RouterLink, SheetAmount,
    StatusChip, VehicleThumb,
  ],
  host: { class: 'block' },
  template: `
    @let m = item();
    <div class="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
      <div class="min-w-0 space-y-stack">
        @if (!seesCost()) {
          @if (m.items.length) {
            <app-list-group heading="Peças" headInside flushTop data-card="parts">
              <dl appKvList dense>
                @for (part of m.items; track part.id) {
                  <div data-part><dt class="min-w-0! wrap-anywhere">{{ part.name }}</dt><dd class="shrink-0">{{ quantity(part.quantity) }}</dd></div>
                }
              </dl>
            </app-list-group>
          }
        } @else {
        <app-list-group heading="Custos" headInside flushTop data-card="costs">
          <app-sheet-amount class="px-card pb-3" [cents]="m.costCents" />
          <dl appKvList dense>
            @for (part of m.items; track part.id) {
              <div data-part>
                <dt class="min-w-0! wrap-anywhere">{{ part.name }}@if (part.quantity !== 1) {, <span class="whitespace-nowrap">{{ quantity(part.quantity) }} × {{ part.unitPriceCents | brl }}</span>}</dt>
                <dd class="shrink-0 whitespace-nowrap">{{ part.totalCents | brl }}</dd>
              </div>
            } @empty {
              <div><dt>Peças</dt><dd>Só mão de obra</dd></div>
            }
            <div><dt>Mão de obra</dt><dd class="whitespace-nowrap">{{ m.labourCostCents | brl }}</dd></div>
            @if (m.surchargeCents) {
              <div>
                <dt class="min-w-0! wrap-anywhere">Acréscimos@if (m.surchargeNote) {, {{ m.surchargeNote }}}</dt>
                <dd class="shrink-0 whitespace-nowrap">{{ m.surchargeCents | brl }}</dd>
              </div>
            }
            @if (m.discountCents) {
              <div><dt>Desconto</dt><dd class="whitespace-nowrap">- {{ m.discountCents | brl }}</dd></div>
            }
          </dl>
        </app-list-group>
        }

        <app-maintenance-documents-card [maintenanceId]="m.id" />
      </div>

      <div class="grid min-w-0 items-start gap-stack md:max-lg:grid-cols-2">
        <app-list-group heading="Serviço" headInside flushTop data-card="service">
          <dl appKvList dense>
            @for (fact of facts(); track fact.label) {
              <div><dt class="shrink-0! whitespace-nowrap">{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
            }
          </dl>
        </app-list-group>

        <app-list-group heading="Próximo serviço" headInside flushTop data-card="next">
          @if (nextBadge(); as badge) {
            <app-status-chip groupNote size="sm" [colorClass]="badge.chip">{{ badge.label }}</app-status-chip>
          }
          <dl appKvList dense>
            <div><dt>Data</dt><dd>{{ m.nextServiceDate ? date(m.nextServiceDate) : 'Não informada' }}</dd></div>
            <div><dt>Hodômetro</dt><dd>{{ nextKm() ?? 'Não informado' }}</dd></div>
          </dl>
        </app-list-group>

        <app-list-group heading="Observações" headInside flushTop data-card="notes">
          <p class="px-card pb-2 text-base whitespace-pre-wrap text-pretty" [class]="m.notes ? 'text-fg' : 'text-fg-muted'">{{ m.notes || 'Sem observações.' }}</p>
        </app-list-group>

        <app-list-group data-card="vehicle">
          <a appListRow data-link="vehicle" [routerLink]="['/veiculos', m.vehicleId]">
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
export class MaintenanceDetailBoard {
  private readonly access = inject(AccessService);
  /** Without Gastos the server leaves the values out: the parts stay, by name. */
  protected readonly seesCost = computed(() => this.access.canSee('EXPENSES'));
  readonly item = input.required<Maintenance>();
  readonly vehicle = input<Vehicle | null>(null);
  /** "Vencido" ou "Vence em N dias"; a data em dia fala sozinha. */
  readonly nextBadge = input<{ label: string; chip: string } | null>(null);

  protected readonly date = fullDate;
  protected readonly quantity = formatQuantity;

  protected readonly nextKm = computed(() => formatKm(this.item().nextServiceHodometer));
  protected readonly facts = computed(() => {
    const m = this.item();
    return [
      ...(titleMayCut(m.description) ? [{ label: 'Descrição', value: m.description }] : []),
      { label: 'Tipo', value: maintenanceTypeName(m.type) },
      { label: 'Data', value: fullDate(m.serviceDate) },
      { label: 'Hodômetro', value: formatKm(m.hodometerReading) ?? 'Não informado' },
      { label: 'Oficina', value: m.provider || 'Não informada' },
      { label: 'Nota fiscal', value: m.invoiceNumber || 'Não informada' },
      { label: 'Quem pagou', value: EXPENSE_PAID_BY_LABELS[paidByOrDefault(m.paidBy)] },
    ];
  });
  protected readonly plate = computed(() => formatPlate(this.vehicle()?.plate, { empty: 'Abrir o veículo' }));
  protected readonly model = computed(() => {
    const v = this.vehicle();
    return v ? [formatVehicleLabel(v.brand, v.model), formatKm(v.hodometer)].filter(Boolean).join(', ') : '';
  });
}
