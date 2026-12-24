import type { StatusChipTone } from '../../components/core/status-chip/status-chip';
import { EXPENSE_PAID_BY_BADGES } from '../../types/expense-paid-by.types';
import type {
  IncidentInsuranceStatus,
  IncidentResolutionStatus,
  VehicleIncidentListItem,
} from '../../types/vehicle-incident.types';
import type { VehicleListItem } from '../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { nearDay } from '../../utils/near-day';

/** Uma linha da lista de Sinistros pronta para o visual novo. Nunca traz dado do terceiro (LGPD). */
export interface IncidentRowView {
  readonly item: VehicleIncidentListItem;
  readonly plate: string;
  readonly model: string;
  /** "Colisão, seguro acionado": a situação do carro é o chip, a do seguro é texto. */
  readonly title: string;
  readonly day: string;
  readonly time: string;
  /** "Pago pelo motorista"; a locadora é o normal e não aparece. */
  readonly paidBy: string | null;
  /** O custo real quando existe, senão o estimado; a nota diz qual é. */
  readonly costCents: number | null;
  /** A linha de baixo no celular: "07/12 às 14:30, Rua Exemplo, 200. Custo estimado". */
  readonly note: string;
  readonly status: { readonly label: string; readonly tone: StatusChipTone };
}

const TONE: Record<IncidentResolutionStatus, StatusChipTone> = {
  OPEN: 'amber',
  IN_REPAIR: 'blue',
  RESOLVED: 'green',
  WRITTEN_OFF: 'neutral',
};

const INSURANCE: Record<IncidentInsuranceStatus, string> = {
  NOT_FILED: 'seguro não acionado',
  FILED: 'seguro acionado',
  APPROVED: 'seguro aprovado',
  DENIED: 'seguro negado',
  PAID: 'seguro indenizado',
};

export function incidentRowView(
  item: VehicleIncidentListItem,
  vehicle: VehicleListItem | undefined,
  today: string,
): IncidentRowView {
  const day = nearDay(item.occurredAt, today);
  const time = item.occurredAt?.slice(11, 16) ?? '';
  const paidBy = (item.paidBy && EXPENSE_PAID_BY_BADGES[item.paidBy]) || null;
  const real = item.actualCostCents ?? null;
  const costCents = real ?? item.estimatedCostCents ?? null;
  const cost = costCents === null ? null : real === null ? 'Custo estimado' : 'Custo real';
  return {
    item,
    plate: vehicle ? formatPlate(vehicle.plate) : '—',
    model: vehicle ? formatVehicleLabel(vehicle.brand, vehicle.model) : '',
    title: `${item.incidentTypeLabel}, ${INSURANCE[item.insuranceStatus] ?? item.insuranceStatusLabel}`,
    day,
    time,
    paidBy,
    costCents,
    note: [
      [time ? `${day} às ${time}` : day, item.location?.trim()].filter(Boolean).join(', '),
      cost && paidBy ? `${cost}, ${paidBy.charAt(0).toLowerCase()}${paidBy.slice(1)}` : (cost ?? paidBy),
    ]
      .filter(Boolean)
      .join('. '),
    status: { label: item.resolutionStatusLabel, tone: TONE[item.resolutionStatus] ?? 'neutral' },
  };
}
