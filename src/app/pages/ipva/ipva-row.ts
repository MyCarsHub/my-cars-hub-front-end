import type { StatusChipTone } from '../../components/core/status-chip/status-chip';
import type { VehicleThumbSource } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import type { IpvaFleetRow } from '../../types/fleet-finance.types';
import type { IpvaInstallmentStatus } from '../../types/vehicle-ipva.types';
import type { VehicleListItem } from '../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { nearDay } from '../../utils/near-day';

const CHIP: Record<IpvaInstallmentStatus, { label: string; tone: StatusChipTone }> = {
  PAID: { label: 'Pago', tone: 'green' },
  OVERDUE: { label: 'Vencido', tone: 'red' },
  PENDING: { label: 'Em aberto', tone: 'amber' },
};

/** One row of the IPVA list in the new look: a vehicle in a year. */
export interface IpvaRowView {
  readonly item: IpvaFleetRow;
  readonly id: string;
  readonly plate: string;
  readonly model: string;
  readonly picture: VehicleThumbSource;
  /** "2 de 3". */
  readonly paidOf: string;
  readonly next: string;
  /** Beside the plate on the phone: what is still to pay, or the whole when it is all paid. */
  readonly phoneCents: number;
  readonly status: { readonly label: string; readonly tone: StatusChipTone };
  /** Beside the chip on the phone: "Venceu em 16/12", "2 vencidas, desde 16/12", "Tudo pago". */
  readonly note: string;
  /** Under the chip in the table, only for more than one late installment. */
  readonly lateNote: string | null;
}

function noteOf(row: IpvaFleetRow, next: string): string {
  if (!row.nextDueDate) return row.status === 'PAID' ? 'Tudo pago' : 'Sem vencimento';
  if (row.overdueCount > 1) return `${row.overdueCount} vencidas, desde ${next}`;
  return `${row.status === 'OVERDUE' ? 'Venceu' : 'Próxima'} em ${next}`;
}

export function ipvaRowView(
  row: IpvaFleetRow,
  vehicle: VehicleListItem | undefined,
  today: string,
): IpvaRowView {
  const next = nearDay(row.nextDueDate, today);
  return {
    item: row,
    id: row.vehicleId,
    plate: formatPlate(row.vehiclePlate),
    model: formatVehicleLabel(row.vehicleBrand, row.vehicleModel),
    picture: vehicle ?? {},
    paidOf: `${row.paidCount} de ${row.installmentsCount}`,
    next,
    phoneCents: row.status === 'PAID' ? row.totalCents : row.openCents,
    status: CHIP[row.status] ?? CHIP.PENDING,
    note: noteOf(row, next),
    lateNote: row.overdueCount > 1 ? `${row.overdueCount} parcelas vencidas` : null,
  };
}
