import type { StatusChipTone } from '../../components/core/status-chip/status-chip';
import type { VehicleThumbSource } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import type { WriteWords } from '../../services/record-write';
import type { FinancingListItem, VehicleListItem } from '../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { fullDay } from '../../utils/near-day';

/** What each action says when it fails. */
export const FINANCING_PAY_OFF: WriteWords = {
  maybe: 'O financiamento pode ter sido quitado.',
  refused: 'Não foi possível quitar o financiamento.',
};
export const FINANCING_REMOVE: WriteWords = {
  maybe: 'O financiamento pode ter sido excluído.',
  refused: 'Não foi possível excluir o financiamento.',
};

/** One row of the list of financings, ready for the screen. */
export interface FinancingRowView {
  readonly item: FinancingListItem;
  readonly id: string;
  readonly plate: string;
  readonly model: string;
  readonly picture: VehicleThumbSource;
  /** "12/05/2025". */
  readonly contractDay: string;
  /** "48 parcelas"; empty when the contract has none written. */
  readonly installments: string;
  readonly status: { readonly label: string; readonly tone: StatusChipTone };
  /** Beside the chip on the phone: "2 parcelas vencidas", "Quitado em …", "Contrato de …". */
  readonly note: string;
  /** Under the chip in the table; the contract day has a column of its own there. */
  readonly statusNote: string | null;
  readonly canPayOff: boolean;
}

function countOf(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function financingRowView(
  item: FinancingListItem,
  vehicle: VehicleListItem | undefined,
): FinancingRowView {
  const paidOff = item.status === 'PAID_OFF';
  const overdue = item.overdueInstallments ?? 0;
  const contractDay = fullDay(item.contractDate);
  const statusNote = paidOff
    ? item.paidOffDate
      ? `Quitado em ${fullDay(item.paidOffDate)}`
      : null
    : overdue > 0
      ? countOf(overdue, 'parcela vencida', 'parcelas vencidas')
      : null;
  return {
    item,
    id: item.id,
    plate: formatPlate(item.vehiclePlate),
    model: formatVehicleLabel(item.vehicleBrand, item.vehicleModel),
    picture: vehicle ?? {},
    contractDay,
    installments: item.installments ? countOf(item.installments, 'parcela', 'parcelas') : '',
    status: paidOff
      ? { label: 'Quitado', tone: 'green' }
      : overdue > 0
        ? { label: 'Atrasado', tone: 'red' }
        : { label: 'Em dia', tone: 'green' },
    note: statusNote ?? `Contrato de ${contractDay}`,
    statusNote,
    canPayOff: !paidOff,
  };
}
