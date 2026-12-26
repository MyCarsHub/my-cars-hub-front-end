import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../components/core/icon/icon';
import { KvList } from '../../../components/core/kv-list/kv-list';
import { ListChevron, ListGroup, ListRow } from '../../../components/core/list-group/list-group';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import { KpiCard } from '../../../components/kpi-card/kpi-card';
import { VehicleThumb } from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import type { Fine } from '../../../types/fine.types';
import type { Vehicle } from '../../../types/vehicle.types';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import {
  dateTimeLabel,
  fineAgency,
  fineProviderBase,
  fineSourceLabel,
  fullDate,
  isAutoFine,
  rentalPeriodLabel,
} from '../../../utils/fine-display';
import { FINE_SEVERITY_META } from '../../../utils/status-maps';
import { FineUnlistedCard } from '../lookup/fine-unlisted-card';
import { FineAppealsCard } from './fine-appeals-card';
import { fineAmountDetail, fineSteps, fineWhoTile } from './fine-board-model';
import { fineRights } from '../fine-rights';
import { type FineNextAction, fineWhoPaysTile } from './fine-detail-model';
import { FineHero } from './fine-hero';
import { readerWhoTile } from './fine-reader-view';

interface Fact {
  readonly label: string;
  readonly value: string;
}

/**
 * O detalhe da multa no visual novo: o próximo passo e os três números, o histórico, os recursos e
 * o que está ligado a ela; ao lado, a infração e as observações. A página carrega e age; aqui só se
 * mostra.
 */
@Component({
  selector: 'app-fine-detail-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FineAppealsCard, FineHero, FineUnlistedCard, Icon, KpiCard, KvList, ListChevron, ListGroup, ListRow,
    NgTemplateOutlet, RouterLink, StatusChip, VehicleThumb,
  ],
  host: { class: 'block' },
  template: `
    @let f = fine();
    <div class="grid items-start gap-stack lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
      <div class="min-w-0 space-y-stack">
        <app-fine-hero [fine]="f" [driverName]="payerName()" [today]="today()" (act)="act.emit($event)" />

        <section class="grid grid-cols-2 gap-3" [class.md:grid-cols-3]="f.points !== null" aria-label="Resumo da multa" data-fine-tiles>
          <div app-kpi-card data-kpi="amount" size="compact" label="Valor" [class.max-md:col-span-2]="f.points !== null"
            [stagger]="0" numberFormat="brl-cents" [countTo]="f.amountCents" [detail]="amountDetail()"></div>
          <div app-kpi-card data-kpi="who-pays" size="compact" [label]="who().label" [stagger]="1" [value]="who().value"
            [detail]="who().detail" [pressable]="can.decide()"
            [ariaLabel]="can.decide() ? who().label + ': ' + who().value + '. Decidir quem paga' : null" (pressed)="act.emit('decide')"></div>
          @if (f.points !== null) {
            <div app-kpi-card data-kpi="points" size="compact" label="Pontos" [stagger]="2" numberFormat="integer"
              [countTo]="f.points" [detail]="'Gravidade ' + severity().toLowerCase()"></div>
          }
        </section>

        <app-fine-unlisted-card [vehicleId]="f.vehicleId" />

        <app-list-group heading="Histórico">
          <ol data-fine-timeline>
            @for (step of steps(); track step.key) {
              <li [attr.data-step]="step.key" [attr.data-state]="step.state" [attr.aria-current]="step.state === 'current' ? 'step' : null">
                @if (step.chargeId; as chargeId) {
                  <a appListRow data-link="driver-charge" [routerLink]="['/ajustes', chargeId]">
                    <span class="tile"><app-icon [name]="step.icon" [size]="20" /></span>
                    <span class="t">
                      <span class="flex flex-wrap items-center gap-x-2 gap-y-1"><b>{{ step.label }}</b>
                        @if (step.chip; as chip) { <app-status-chip size="sm" [tone]="chip.tone" data-charge-status>{{ chip.label }}</app-status-chip> }
                      </span>
                      <small class="tabular-nums">{{ step.detail }}</small><span class="sr-only">Ver cobrança</span>
                    </span>
                    <app-list-chevron />
                  </a>
                  @if (step.pixUrl; as pix) {
                    <a appListRow inset data-link="driver-charge-pix" [href]="pix" target="_blank" rel="noopener noreferrer">
                      <span class="t"><b>Pix da cobrança</b><small>Abre em outra aba</small></span>
                      <app-list-chevron />
                    </a>
                  }
                } @else {
                  <div appListRow>
                    <span class="tile"><app-icon [name]="step.icon" [size]="20" /></span>
                    <span class="t">
                      <span class="flex flex-wrap items-center gap-x-2 gap-y-1"><b>{{ step.label }}</b>
                        @if (step.chip; as chip) { <app-status-chip size="sm" [tone]="chip.tone">{{ chip.label }}</app-status-chip> }
                        @else if (step.state === 'current') { <app-status-chip size="sm" tone="amber" data-step-now>Agora</app-status-chip> }
                      </span>
                      @if (step.detail) { <small class="tabular-nums">{{ step.detail }}</small> }
                    </span>
                    @if (step.when) { <span class="v">{{ step.when }}</span> }
                  </div>
                }
              </li>
            }
          </ol>
        </app-list-group>

        @if (f.appeals?.length) {
          <app-fine-appeals-card [fine]="f" [plate]="vehicle()?.plate ?? null" [driverName]="driverName()" (changed)="changed.emit($event)" />
        }

        <app-list-group heading="Ligada a">
          <a appListRow data-link="vehicle" [routerLink]="['/veiculos', f.vehicleId]">
            @if (vehicle(); as v) { <app-vehicle-thumb class="h-12! w-15! flex-none" sizes="60px" [vehicle]="v" /> }
            @else { <span class="tile"><app-icon name="car" [size]="20" /></span> }
            <span class="t"><b class="tabular-nums">{{ plate() }}</b>@if (model()) { <small>{{ model() }}</small> }</span>
            <app-list-chevron />
          </a>
          @if (f.driverId; as driverId) {
            <a appListRow data-link="driver" [routerLink]="['/motoristas', driverId]">
              <span class="tile"><app-icon name="user" [size]="20" /></span>
              <span class="t"><b>{{ driver() || 'Abrir o motorista' }}</b><small>Motorista</small></span>
              <app-list-chevron />
            </a>
          } @else {
            <div appListRow data-link="driver-none">
              <span class="tile"><app-icon name="user" [size]="20" /></span>
              <span class="t"><b>Motorista não informado</b>@if (can.change()) { <small>Escolha em Editar</small> }</span>
            </div>
          }
          @if (f.rental; as rental) {
            <a appListRow data-link="rental" [routerLink]="['/alugueis', rental.id]">
              <span class="tile"><app-icon name="key" [size]="20" /></span>
              <span class="t"><b class="tabular-nums">Aluguel de {{ period() }}</b><small>{{ rentalLine() }}</small></span>
              <app-list-chevron />
            </a>
          } @else {
            <div appListRow data-link="rental-none">
              <span class="tile"><app-icon name="key" [size]="20" /></span>
              <span class="t"><b>Sem aluguel ligado</b>@if (can.change()) { <small>Ligue em Editar</small> }</span>
            </div>
          }
        </app-list-group>
      </div>

      <div class="grid min-w-0 items-start gap-stack md:max-lg:grid-cols-2">
        <app-list-group heading="A infração" flushTop>
          <dl appKvList dense data-fine-origin-card>
            @for (fact of facts(); track fact.label) {
              <div><dt class="shrink-0 whitespace-nowrap">{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
            }
          </dl>
          @if (auto()) {
            <p class="px-card pt-1 pb-3 text-sm text-pretty text-fg-muted">Os campos vindos do órgão não são editáveis.</p>
          }
        </app-list-group>

        <app-list-group heading="Observações">
          @if (can.change()) {
            <a appListRow data-link="notes" [routerLink]="['/multas', f.id, 'editar']">
              <span class="tile"><app-icon name="edit" [size]="20" /></span>
              <ng-container [ngTemplateOutlet]="notes" />
              <app-list-chevron />
            </a>
          } @else {
            <div appListRow data-link="notes-read"><ng-container [ngTemplateOutlet]="notes" /></div>
          }
          <ng-template #notes>
            @if (f.notes) {
              <span class="t text-base whitespace-pre-wrap text-fg">{{ f.notes }}</span>
            } @else {
              <span class="t"><b>Sem observações</b><small>Texto que fica na multa</small></span>
            }
          </ng-template>
        </app-list-group>
      </div>
    </div>
  `,
})
export class FineDetailBoard {
  readonly fine = input.required<Fine>();
  readonly vehicle = input<Vehicle | null>(null);
  /** O motorista escrito na multa. */
  readonly driverName = input<string | null>(null);
  /** Quem recebe a cobrança: o motorista do aluguel, que pode ser outro. */
  readonly payerName = input<string | null>(null);
  readonly today = input.required<string>();

  readonly act = output<FineNextAction>();
  readonly changed = output<Fine>();

  protected readonly amountDetail = computed(() => fineAmountDetail(this.fine(), this.today()));
  protected readonly can = fineRights();
  protected readonly who = computed(() => {
    const [fine, payer] = [this.fine(), this.payerName()];
    return fineWhoTile(fine, payer, readerWhoTile(fine, payer, fineWhoPaysTile(fine, payer), this.can));
  });
  protected readonly severity = computed(() => FINE_SEVERITY_META[this.fine().severity].label);
  protected readonly steps = computed(() =>
    fineSteps(this.fine(), this.payerName(), this.today(), this.can.seesCharges()),
  );
  protected readonly driver = computed(() => formatPersonName(this.driverName() ?? ''));
  protected readonly plate = computed(() => formatPlate(this.vehicle()?.plate, { empty: 'Abrir o veículo' }));
  protected readonly model = computed(() => {
    const v = this.vehicle();
    return v ? [formatVehicleLabel(v.brand, v.model), v.yearModel].filter(Boolean).join(', ') : '';
  });
  protected readonly period = computed(() => {
    const rental = this.fine().rental;
    return rental ? rentalPeriodLabel(rental) : '';
  });
  protected readonly rentalLine = computed(() => {
    const { rental, infractionDate } = this.fine();
    const day = infractionDate.slice(0, 10);
    const had = !!rental && rental.startDate <= day && (!rental.endDate || day <= rental.endDate);
    return had ? 'Estava com o carro no dia' : 'Ligado a esta multa';
  });

  protected readonly auto = computed(() => isAutoFine(this.fine()));
  protected readonly facts = computed<Fact[]>(() => {
    const f = this.fine();
    const agency = fineAgency(f.issuingAgency);
    const list: Fact[] = [
      { label: 'Data', value: comma(dateTimeLabel(f.infractionDate)) },
      { label: 'Gravidade', value: this.severity() },
      { label: 'Pontos', value: f.points === null ? 'Não informado' : String(f.points) },
      { label: 'Código', value: f.infractionCode || 'Não informado' },
      { label: 'Local', value: f.location || 'Não informado' },
      { label: 'Vencimento', value: f.dueDate ? fullDate(f.dueDate) : 'Não informado' },
      { label: agency?.kind === 'code' ? 'Órgão (código)' : 'Órgão', value: agency?.text ?? 'Não informado' },
      { label: 'Origem', value: fineSourceLabel(f) },
    ];
    if (f.status === 'PAID' && f.paidDate) list.splice(6, 0, { label: 'Paga em', value: fullDate(f.paidDate) });
    // O título da página corta o nome comprido em 3 linhas: aqui ele está inteiro.
    if (f.description.length > 54) list.unshift({ label: 'Infração', value: f.description });
    if (!this.auto()) return [...list, { label: 'Cadastrada em', value: fullDate(f.createdDate) }];
    const base = fineProviderBase(f.source);
    return [
      ...list,
      { label: 'Achada em', value: [fullDate(f.createdDate), base].filter(Boolean).join(', ') },
      { label: 'Situação no órgão', value: f.externalStatus || 'Não informado' },
      { label: 'Auto de infração', value: f.autoNumber || 'Não informado' },
      { label: 'Conferida de novo', value: f.lastSyncedAt ? comma(dateTimeLabel(f.lastSyncedAt)) : 'Ainda não' },
    ];
  });
}

/** As datas com hora dizem "02/12/2026, 14:37" no visual novo. */
function comma(text: string): string {
  return text.replace(' · ', ', ');
}
