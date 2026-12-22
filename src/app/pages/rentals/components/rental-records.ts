import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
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
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import {
  VehicleThumb,
  type VehicleThumbSource,
} from '../../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { formatBrl } from '../../../pipes/brl.pipe';
import { UiNext } from '../../../services/ui-next.service';
import type { DriverListItem } from '../../../types/driver.types';
import {
  type RentalBillingFrequency,
  type RentalListItemDto,
  type RentalStatus,
  billingFrequencyLabel,
  rentalStatusInfo,
} from '../../../types/rental.types';
import type { VehicleListItem } from '../../../types/vehicle.types';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../../utils/display-format';

export type RentalAction = 'activate' | 'cancel' | 'delete';

export interface RentalActionRequest {
  readonly action: RentalAction;
  readonly rental: RentalListItemDto;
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
    DataListMenuItem,
    RouterLink,
    StatusChip,
    VehicleThumb,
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

  protected readonly next = inject(UiNext).on;
  private readonly router = inject(Router);

  protected readonly noun = ['aluguel', 'aluguéis'] as const;
  protected readonly columns: readonly DataListColumn<RentalListItemDto>[] = [
    { key: 'vehicle', header: 'Veículo', value: (r) => this.vehiclePlate(r), primary: true },
    { key: 'driver', header: 'Motorista', value: (r) => this.driverName(r), card: 'below' },
    { key: 'period', header: 'Período', value: (r) => this.periodText(r), card: 'line' },
    { key: 'billing', header: 'Cobrança', value: (r) => this.billingText(r), card: 'line' },
    {
      key: 'deposit',
      header: 'Caução',
      kind: 'money-cents',
      value: (r) => (r.caucaoAmount > 0 ? r.caucaoAmount : null),
      end: true,
      card: 'line',
      cardLabel: 'Caução',
      optional: true,
    },
    {
      key: 'total',
      header: 'Total',
      kind: 'money-cents',
      value: (r) => r.totalAmount,
      end: true,
      card: 'end',
    },
    { key: 'status', header: 'Situação', kind: 'status', value: (r) => r.status, card: 'line' },
  ];
  protected readonly rowId = (r: RentalListItemDto): string => r.id;
  protected readonly actionsLabel = (r: RentalListItemDto): string =>
    `Ações do aluguel de ${this.vehiclePlate(r)}`;
  protected readonly hasActions = (r: RentalListItemDto): boolean => this.canDelete(r);

  /** O contexto do `ng-template` não carrega o tipo da linha. */
  protected asRental(row: unknown): RentalListItemDto {
    return row as RentalListItemDto;
  }

  /** A linha traz modelo e cor; o tipo (moto, van) vem do cadastro carregado, quando ele tem o carro. */
  protected picture(r: RentalListItemDto): VehicleThumbSource {
    const v = this.vehicles().get(r.vehicleId);
    return {
      type: v?.type,
      model: r.vehicleModel ?? v?.model,
      color: r.vehicleColor ?? v?.color,
    };
  }

  private periodText(r: RentalListItemDto): string {
    const days = this.daysBetween(r.startDate, r.endDate);
    return (
      `${this.formatDate(r.startDate)} a ${this.formatDate(r.endDate)}, ` +
      (days === 1 ? '1 dia' : `${days} dias`)
    );
  }

  private billingText(r: RentalListItemDto): string {
    return [
      this.billingFrequencyLabel(r.billingFrequency),
      r.automaticCharge ? 'pelo Asaas' : 'por fora',
    ].join(', ');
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
    return !this.readOnly() && (r.status === 'RESERVED' || r.status === 'ACTIVE');
  }

  protected canDelete(_r: RentalListItemDto): boolean {
    // Backend agora libera delete em qualquer status (RentalService.delete()).
    // O motorista nao gerencia aluguel: o servidor nega, entao o menu nem oferece.
    return !this.readOnly();
  }

  protected canCancel(r: RentalListItemDto): boolean {
    return !this.readOnly() && r.status === 'RESERVED';
  }

  /**
   * Manual activation only for rentals created without automatic Asaas charge.
   * Aligns with backend `RentalService.activate` guard (isAutomaticCharge ⇒ 409).
   */
  protected canActivate(r: RentalListItemDto): boolean {
    return !this.readOnly() && r.status === 'RESERVED' && r.automaticCharge === false;
  }

  /**
   * True when the rental is waiting for Asaas payment confirmation to be
   * activated by webhook (no manual "Iniciar" button should be shown).
   */
  protected isAwaitingPayment(r: RentalListItemDto): boolean {
    return r.status === 'RESERVED' && r.automaticCharge === true;
  }
}
