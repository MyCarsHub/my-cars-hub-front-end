import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { ActionsMenu } from '../../../components/core/actions-menu/actions-menu';
import { Button } from '../../../components/core/button/button';
import { Initials } from '../../../components/core/initials/initials';
import { StatusChip } from '../../../components/core/status-chip/status-chip';
import {
  DataList,
  DataListActions,
  DataListCell,
  DataListLeading,
  type DataListColumn,
  type DataListMenuHeader,
} from '../../../components/lists/data-list/data-list';
import { DataListMenuItem } from '../../../components/lists/data-list/data-list-menu-item';
import { PersonNamePipe } from '../../../pipes/person-name.pipe';
import { recordRights } from '../../../services/record-rights';
import { UiNext } from '../../../services/ui-next.service';
import type { DriverListItem, DriverStatus } from '../../../types/driver.types';
import type { RentalListItemDto } from '../../../types/rental.types';
import { todayInBusinessTz } from '../../../utils/business-clock';
import { formatPersonName, formatPlate, formatVehicleLabel } from '../../../utils/display-format';
import { driverStatusMeta } from '../../../utils/status-maps';

function formatPhone(phone: string | null): string {
  const d = (phone ?? '').replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return phone ?? '—';
}

/** "B, nº 01234567890": a categoria e o número da CNH, o que houver. */
function licenseText(driver: DriverListItem): string {
  const number = driver.licenseNumber ? `nº ${driver.licenseNumber}` : null;
  return [driver.licenseCategory, number].filter(Boolean).join(', ');
}

/**
 * Os registros da lista de Motoristas, nos dois visuais: hoje, cards no celular e tabela no
 * computador; no visual novo, a `app-data-list`, com os estados e a paginação. Não decide nada: diz
 * o que foi pedido e a página faz.
 */
@Component({
  selector: 'app-driver-records',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActionsMenu,
    Button,
    DataList,
    DataListActions,
    DataListCell,
    DataListLeading,
    DataListMenuItem,
    Initials,
    PersonNamePipe,
    RouterLink,
    StatusChip,
  ],
  host: { class: 'block' },
  templateUrl: './driver-records.html',
})
export class DriverRecords {
  readonly drivers = input.required<readonly DriverListItem[]>();

  /** O aluguel em aberto de cada motorista, por id: o carro que está com ele. */
  readonly holders = input<ReadonlyMap<string, RentalListItemDto>>(new Map());

  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly filtered = input(false);
  readonly page = input(0);
  readonly totalPages = input(1);
  readonly total = input<number | null>(null);

  /** Suspender ou reativar, conforme o status de agora. */
  readonly statusToggled = output<DriverListItem>();
  readonly removed = output<DriverListItem>();
  readonly pageChange = output<number>();
  readonly retry = output<void>();
  readonly clearFilters = output<void>();

  protected readonly next = inject(UiNext).on;
  private readonly router = inject(Router);
  protected readonly can = recordRights('DRIVERS');

  protected readonly noun = ['motorista', 'motoristas'] as const;
  protected readonly columns: readonly DataListColumn<DriverListItem>[] = [
    { key: 'name', header: 'Motorista', value: (d) => d.name, primary: true },
    {
      key: 'phone',
      header: 'Telefone',
      value: (d) => formatPhone(d.phone),
      card: 'none',
      nowrap: true,
    },
    { key: 'car', header: 'Carro', value: (d) => this.car(d)?.plate, card: 'below', nowrap: true },
    { key: 'license', header: 'CNH', value: licenseText, card: 'none', nowrap: true },
    { key: 'expiry', header: 'CNH vence', value: (d) => d.licenseExpiry, card: 'none' },
    { key: 'status', header: 'Situação', kind: 'status', value: (d) => d.status, card: 'line' },
  ];
  protected readonly rowId = (d: DriverListItem): string => d.id;
  protected readonly actionsLabel = (d: DriverListItem): string =>
    `Ações de ${formatPersonName(d.name)}`;
  protected readonly menuHeader = (d: DriverListItem): DataListMenuHeader => ({
    heading: formatPersonName(d.name),
    subtitle: driverStatusMeta(d.status).label,
  });

  /** O contexto do `ng-template` não carrega o tipo da linha. */
  protected asDriver(row: unknown): DriverListItem {
    return row as DriverListItem;
  }

  /** O carro que está com ele agora; reservado ainda não está. */
  private car(d: DriverListItem): { plate: string; label: string } | null {
    const rental = this.holders().get(d.id);
    if (rental?.status !== 'ACTIVE' || !rental.vehiclePlate) return null;
    return {
      plate: formatPlate(rental.vehiclePlate),
      label: formatVehicleLabel(rental.vehicleBrand, rental.vehicleModel),
    };
  }

  /** "TST-3D13, Renault Kwid Zen 1.0" na linha do celular; na tabela, a placa. */
  protected carText(d: DriverListItem, card: boolean): string {
    const car = this.car(d);
    if (!card) return car?.plate ?? '—';
    if (car) return [car.plate, car.label].filter(Boolean).join(', ');
    return this.isWorking(d) ? 'Com carro alugado' : 'Sem carro';
  }

  protected expired(iso: string | null): boolean {
    return iso !== null && iso < todayInBusinessTz();
  }

  /** O fato da CNH na linha do celular: a data, ou o número e a data quando ela não preocupa. */
  protected licenseFact(d: DriverListItem): string {
    const day = this.formatDate(d.licenseExpiry);
    if (this.expired(d.licenseExpiry)) return `CNH venceu em ${day}`;
    if (this.isExpiringSoon(d.licenseExpiry)) return `CNH vence em ${day}`;
    const parts = [
      d.licenseNumber ? `CNH ${d.licenseNumber}` : 'CNH',
      d.licenseExpiry && `até ${day}`,
    ];
    return d.licenseNumber || d.licenseExpiry ? parts.filter(Boolean).join(', ') : 'Sem CNH';
  }

  protected openDetail(driver: DriverListItem): void {
    void this.router.navigate(['/motoristas', driver.id]);
  }

  protected toggleFromCard(driver: DriverListItem, event: Event): void {
    event.stopPropagation();
    this.statusToggled.emit(driver);
  }

  protected removeFromCard(driver: DriverListItem, event: Event): void {
    event.stopPropagation();
    this.removed.emit(driver);
  }

  protected statusLabel(status: DriverStatus): string {
    return driverStatusMeta(status).label;
  }

  protected statusChip(status: DriverStatus): string {
    return driverStatusMeta(status).chip;
  }

  protected formatPhone(phone: string | null): string {
    return formatPhone(phone);
  }

  protected formatDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso + 'T00:00:00').toLocaleDateString('pt-BR');
  }

  protected isExpiringSoon(iso: string | null): boolean {
    if (!iso) return false;
    const days = (new Date(iso + 'T00:00:00').getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    return days < 30;
  }

  /** Em serviço: nem status nem exclusão mudam por aqui; o aluguel precisa acabar primeiro. */
  protected isWorking(driver: DriverListItem): boolean {
    return driver.status === 'WORKING';
  }

  protected toggleStatusLabel(driver: DriverListItem): string {
    return driver.status === 'SUSPENDED' ? 'Reativar' : 'Suspender';
  }

  protected toggleStatusTooltip(driver: DriverListItem): string | null {
    return this.isWorking(driver)
      ? 'Motorista em serviço não pode ter o status alterado manualmente. Encerre o aluguel primeiro.'
      : null;
  }

  protected deleteTooltip(driver: DriverListItem): string | null {
    return this.isWorking(driver)
      ? 'Motorista em serviço não pode ser excluído. Encerre o aluguel primeiro.'
      : null;
  }
}
