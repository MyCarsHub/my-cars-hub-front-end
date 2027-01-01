import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { Button } from '../../../components/core/button/button';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import {
  DataList,
  DataListActions,
  DataListCell,
  DataListLeading,
  type DataListColumn,
  type DataListMenuHeader,
} from '../../../components/lists/data-list/data-list';
import {
  VehicleThumb,
  type VehicleThumbSource,
} from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { formatBrl } from '../../../pipes/brl.pipe';
import { AccessService } from '../../../services/access.service';
import { ACTION_ACCESS } from '../../../services/action-access';
import { rowAmounts } from '../../../services/row-amounts';
import { UiNext } from '../../../services/ui-next.service';
import type { DriverListItem } from '../../../types/driver.types';
import {
  type RentalBillingFrequency,
  type RentalListItemDto,
  type RentalStatus,
  billingFrequencyLabel,
  rentalStatusInfo,
} from '../../../types/rental.types';
import type { ChargeDue } from '../../../types/charges-due.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { todayInBusinessTz } from '../../../utils/business-clock';
import type { RentalDue } from '../due/rental-due';
import { WhatsappChargeSheet } from '../due/whatsapp-charge-sheet';
import { RentalRowActions } from './rental-row-actions';

export type RentalAction = 'activate' | 'cancel' | 'delete';

export interface RentalActionRequest {
  readonly action: RentalAction;
  readonly rental: RentalListItemDto;
}

const YEAR_DAYS = 365;

/** Um período de 12 meses ou mais, ou um a mais de 12 meses de hoje, repete dia e mês. */
function needsYear(start: string, end: string, days: number): boolean {
  if (days >= YEAR_DAYS) return true;
  const away = (iso: string): number =>
    Math.abs(new Date(iso + 'T00:00:00').getTime() - Date.now()) / 86_400_000;
  return away(start) >= YEAR_DAYS || away(end) >= YEAR_DAYS;
}

/**
 * Os registros da lista de Aluguéis, nos dois visuais: hoje, cards no celular e tabela no
 * computador; no visual novo, a `app-data-list`, com os estados e a paginação. Não decide nada: diz
 * o que foi pedido e a página pergunta e faz.
 */
@Component({
  selector: 'app-rental-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu,
    Button,
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    NgTemplateOutlet,
    RentalRowActions,
    RouterLink,
    StatusChip,
    VehicleThumb,
    WhatsappChargeSheet,
  ],
  host: { class: 'block' },
  templateUrl: './rental-records.html',
})
export class RentalRecords {
  readonly rentals = input.required<readonly RentalListItemDto[]>();
  /** O motorista vê os próprios aluguéis e não gerencia nenhum. */
  readonly readOnly = input(false);
  /** Cadastro carregado, por id: o plano B dos nomes e, no visual novo, o desenho do carro. */
  readonly vehicles = input<ReadonlyMap<string, VehicleListItem>>(new Map());
  readonly drivers = input<ReadonlyMap<string, DriverListItem>>(new Map());

  /** O que vence e o que está em atraso; `null` no visual de hoje. */
  readonly due = input<RentalDue | null>(null);
  /** Excluídos que ainda dá para desfazer (visual novo): fora da vista. */
  readonly gone = input<ReadonlySet<string>>(new Set());
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  readonly act = output<RentalActionRequest>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();
  /** Conferida antes do WhatsApp, a cobrança já não era a da lista: ler de novo. */
  readonly stale = output<void>();

  protected readonly next = inject(UiNext).on;
  private readonly router = inject(Router);
  private readonly access = inject(AccessService);
  protected readonly canChange = computed(
    () => !this.readOnly() && this.access.canChange('RENTALS'),
  );

  /** The column of today's table. The driver keeps it: it says who waits for the payment. */
  protected readonly showsActions = computed(
    () =>
      this.readOnly() ||
      this.canChange() ||
      this.access.meets(ACTION_ACCESS.rentalDelete) ||
      this.access.meets(ACTION_ACCESS.rentalCancel),
  );

  protected readonly noun = ['aluguel', 'aluguéis'] as const;
  /** Total, caução and how the rental is charged: the last one is hidden together with the money. */
  protected readonly showsMoney = rowAmounts('CHARGES');
  protected readonly columns = computed(() => {
    const header = this.due()?.amountHeader();
    return this.allColumns
      .filter(({ key }) => this.showsMoney() || (key !== 'total' && key !== 'deposit'))
      .map((column) => (header && column.key === 'total' ? { ...column, header } : column));
  });
  /** A pergunta que ficou sem resposta; com outro filtro junto, a frase de sempre. */
  readonly noMatch = input<string | null>(null);

  /** A cobrança aberta em "Cobrar no WhatsApp". */
  protected readonly reminding = signal<{
    readonly charge: ChargeDue;
    readonly phone: string;
    readonly automatic: boolean;
    readonly others: readonly ChargeDue[];
  } | null>(null);

  protected remind(rental: RentalListItemDto, phone: string): void {
    const charge = this.due()?.chargeOf(rental);
    if (!charge) return;
    const others = this.due()?.othersOf(charge) ?? [];
    this.reminding.set({ charge, phone, others, automatic: rental.automaticCharge === true });
  }
  private readonly allColumns: readonly DataListColumn<RentalListItemDto>[] = [
    { key: 'vehicle', header: 'Veículo', value: (r) => this.vehiclePlate(r), primary: true },
    { key: 'driver', header: 'Motorista', value: (r) => this.driverName(r), card: 'below' },
    { key: 'period', header: 'Período', value: (r) => this.periodText(r), card: 'line' },
    {
      key: 'billing',
      header: 'Cobrança',
      value: (r) => this.billingFrequencyLabel(r.billingFrequency),
      card: 'none',
    },
    {
      key: 'deposit',
      header: 'Caução',
      kind: 'money-cents',
      value: (r) => (r.caucaoAmount > 0 ? r.caucaoAmount : null),
      end: true,
      card: 'none',
      optional: true,
    },
    {
      key: 'total',
      header: 'Total',
      kind: 'money-cents',
      value: (r) => (this.due()?.amountHeader() ? this.due()!.cents(r) : r.totalAmount),
      end: true,
      card: 'end',
    },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status, card: 'line' },
  ];
  protected readonly rowId = (r: RentalListItemDto): string => r.id;
  protected readonly actionsLabel = (r: RentalListItemDto): string =>
    `Ações do aluguel de ${this.vehiclePlate(r)}`;
  protected readonly menuHeader = (r: RentalListItemDto): DataListMenuHeader => ({
    // De quem é o aluguel no título; o carro já está na foto.
    heading: this.driverName(r) === '—' ? this.vehiclePlate(r) : this.driverName(r),
    subtitle: [this.vehicleModel(r), this.vehiclePlate(r)].filter((t) => t && t !== '—').join(', '),
    cover: { photo: this.picture(r).photoUrl, color: this.picture(r).color },
  });
  /** O menu do visual novo também leva às partes do aluguel: quem só vê o tem. */
  protected readonly hasActions = (): boolean => !this.readOnly();

  /** O contexto do `ng-template` não carrega o tipo da linha. */
  protected asRental(row: unknown): RentalListItemDto {
    return row as RentalListItemDto;
  }

  /** A linha traz modelo e cor; a foto e o tipo (moto, van) vêm do cadastro carregado, quando ele tem o carro. */
  protected picture(r: RentalListItemDto): VehicleThumbSource {
    const v = this.vehicles().get(r.vehicleId);
    return {
      photoUrl: v?.photoUrl,
      type: v?.type,
      model: r.vehicleModel ?? v?.model,
      color: r.vehicleColor ?? v?.color,
    };
  }

  /** "10/10 a 16/01, 98 dias". O ano só entra quando sem ele a data ficaria em dúvida. */
  protected periodText(r: RentalListItemDto): string {
    if (!r.startDate) return '—';
    const days = this.daysBetween(r.startDate, r.endDate);
    const day = needsYear(r.startDate, r.endDate, days)
      ? (iso: string) => this.formatDate(iso)
      : (iso: string) => this.formatDate(iso).slice(0, 5);
    return `${day(r.startDate)} a ${day(r.endDate)}, ` + (days === 1 ? '1 dia' : `${days} dias`);
  }

  /** O reservado, na linha do celular: a retirada e o que falta para começar, num fato só. */
  protected pickupText(r: RentalListItemDto): string {
    const day = this.formatDate(r.startDate).slice(0, 5);
    const when = r.startDate < todayInBusinessTz() ? `Retirada era ${day}` : `Retira em ${day}`;
    if (!this.showsMoney()) return when;
    return `${when}, ${this.isAwaitingPayment(r) ? 'aguardando pagamento' : 'cobrança por fora'}`;
  }

  protected actFromCard(action: RentalAction, rental: RentalListItemDto, event: Event): void {
    event.stopPropagation();
    this.act.emit({ action, rental });
  }

  protected statusInfo(status: RentalStatus): { label: string; chip: string } {
    return rentalStatusInfo(status);
  }

  protected billingFrequencyLabel(f: RentalBillingFrequency | undefined | null): string {
    return f ? billingFrequencyLabel(f) : '—';
  }

  /** A linha manda; o cadastro carregado e o plano B para uma resposta sem os campos. */
  protected vehiclePlate(r: RentalListItemDto): string {
    if (r.vehiclePlate) return formatPlate(r.vehiclePlate);
    const v = this.vehicles().get(r.vehicleId);
    if (!v) return '—';
    return formatPlate(v.plate);
  }

  protected vehicleModel(r: RentalListItemDto): string {
    const fromRow = formatVehicleLabel(r.vehicleBrand, r.vehicleModel);
    if (fromRow) return fromRow;
    const v = this.vehicles().get(r.vehicleId);
    return v ? formatVehicleLabel(v.brand, v.model) : '';
  }

  protected driverName(r: RentalListItemDto): string {
    if (r.driverName) return formatPersonName(r.driverName);
    return formatPersonName(this.drivers().get(r.driverId)?.name) || '—';
  }

  /** `undefined` = fora dos carregados. Aqui e não no template, onde `?.` devolve `null`. */
  protected driverPhone(r: RentalListItemDto): string | null | undefined {
    return this.drivers().get(r.driverId)?.phone;
  }

  protected formatDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('pt-BR');
  }

  protected formatCurrency(cents: number | null | undefined): string {
    return formatBrl(cents);
  }

  protected daysBetween(startIso: string, endIso: string): number {
    if (!startIso || !endIso) return 0;
    const s = new Date(startIso + 'T00:00:00').getTime();
    const e = new Date(endIso + 'T00:00:00').getTime();
    // Fim EXCLUSIVO, igual ao backend e à prévia do form (ver rental-form.ts).
    // Piso de 1 diária para `start == end`, alinhado a `RentalPeriodPlanner
    // .billableDays()`.
    const diff = Math.round((e - s) / 86_400_000);
    return diff > 0 ? diff : 1;
  }

  protected openDetail(r: RentalListItemDto): void {
    this.router.navigate(['/alugueis', r.id]);
  }

  protected canEdit(r: RentalListItemDto): boolean {
    return this.canChange() && (r.status === 'RESERVED' || r.status === 'ACTIVE');
  }

  protected canDelete(_r: RentalListItemDto): boolean {
    // Backend agora libera delete em qualquer status (RentalService.delete()).
    // O motorista nao gerencia aluguel: o servidor nega, entao o menu nem oferece.
    return !this.readOnly() && this.access.meets(ACTION_ACCESS.rentalDelete);
  }

  protected canCancel(r: RentalListItemDto): boolean {
    return (
      !this.readOnly() &&
      r.status === 'RESERVED' &&
      this.access.meets(ACTION_ACCESS.rentalCancel)
    );
  }

  /**
   * Manual activation only for rentals created without automatic Asaas charge.
   * Aligns with backend `RentalService.activate` guard (isAutomaticCharge ⇒ 409).
   */
  protected canActivate(r: RentalListItemDto): boolean {
    return this.canChange() && r.status === 'RESERVED' && r.automaticCharge === false;
  }

  /**
   * True when the rental is waiting for Asaas payment confirmation to be
   * activated by webhook (no manual "Iniciar" button should be shown).
   */
  protected isAwaitingPayment(r: RentalListItemDto): boolean {
    return r.status === 'RESERVED' && r.automaticCharge === true;
  }
}
