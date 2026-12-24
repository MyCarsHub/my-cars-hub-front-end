import type { StatusChipTone } from '../../components/core/status-chip/status-chip';
import type { VehicleThumbSource } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import type { WriteWords } from '../../services/record-write';
import { formatBRL } from '../../types/dashboard.types';
import type { InsuranceListItem, InsuranceStatus } from '../../types/insurance.types';
import type { VehicleListItem } from '../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { fullDay } from '../../utils/near-day';
import { INSURANCE_COVERAGE_LABELS, INSURANCE_STATUS_META } from '../../utils/status-maps';
import { EXPIRING_SOON_DAYS, EXPIRING_URGENT_DAYS } from './insurance-options';

/** What each action says when it fails. */
export const INSURANCE_CANCEL: WriteWords = {
  maybe: 'A apólice pode ter sido cancelada.',
  refused: 'Não foi possível cancelar a apólice.',
};
export const INSURANCE_REMOVE: WriteWords = {
  maybe: 'A apólice pode ter sido excluída.',
  refused: 'Não foi possível excluir a apólice.',
};

/** Tom do chip por status. */
export const INSURANCE_TONE: Record<InsuranceStatus, StatusChipTone> = {
  ACTIVE: 'green',
  EXPIRED: 'red',
  CANCELLED: 'neutral',
  SUSPENDED: 'amber',
};

/** Apólice CANCELLED ou EXPIRED não pode ser editada nem cancelada (o servidor recusa). */
export function canModifyInsurance(item: Pick<InsuranceListItem, 'status'>): boolean {
  return item.status !== 'CANCELLED' && item.status !== 'EXPIRED';
}

/** One row of the list of policies, ready for the screen. */
export interface InsuranceRowView {
  readonly item: InsuranceListItem;
  readonly id: string;
  readonly plate: string;
  readonly model: string;
  readonly picture: VehicleThumbSource;
  /** "Apólice EX-0001"; empty without a number. */
  readonly policy: string;
  readonly coverage: string;
  /** "12/01/2027" and "Desde 12/01/2026". */
  readonly end: string;
  readonly since: string;
  readonly status: { readonly label: string; readonly tone: StatusChipTone };
  /** On the phone: "Apólice EX-0001. Compreensiva, 12/01/26 a 12/01/27. Franquia R$ 2.000,00". */
  readonly note: string;
  readonly canModify: boolean;
}

function shortYear(day: string): string {
  return day.replace(/\/\d{2}(\d{2})$/, '/$1');
}

/** Only an active policy counts the days down: a suspended one is not in force. */
function insuranceStatus(item: InsuranceListItem): { label: string; tone: StatusChipTone } {
  const days = item.daysToExpiry;
  if (item.status === 'ACTIVE' && days !== null && days !== undefined && days <= EXPIRING_SOON_DAYS) {
    if (days < 0) return { label: 'Vencida', tone: 'red' };
    if (days === 0) return { label: 'Vence hoje', tone: 'red' };
    return {
      label: `Vence em ${days} ${days === 1 ? 'dia' : 'dias'}`,
      tone: days <= EXPIRING_URGENT_DAYS ? 'red' : 'amber',
    };
  }
  return {
    label: INSURANCE_STATUS_META[item.status]?.label ?? item.status,
    tone: INSURANCE_TONE[item.status] ?? 'neutral',
  };
}

export function insuranceRowView(
  item: InsuranceListItem,
  vehicle: VehicleListItem | undefined,
): InsuranceRowView {
  const policy = item.policyNumber ? `Apólice ${item.policyNumber}` : '';
  const coverage = INSURANCE_COVERAGE_LABELS[item.coverageType] ?? item.coverageType;
  const start = fullDay(item.startDate);
  const end = fullDay(item.endDate);
  return {
    item,
    id: item.id,
    plate: formatPlate(item.vehiclePlate),
    model: formatVehicleLabel(item.vehicleBrand, item.vehicleModel),
    picture: vehicle ?? {},
    policy,
    coverage,
    end,
    since: `Desde ${start}`,
    status: insuranceStatus(item),
    note: [
      policy,
      `${coverage}, ${shortYear(start)} a ${shortYear(end)}`,
      item.deductibleAmount !== null && item.deductibleAmount !== undefined
        ? `Franquia ${formatBRL(item.deductibleAmount)}`
        : '',
    ]
      .filter(Boolean)
      .join('. '),
    canModify: canModifyInsurance(item),
  };
}
