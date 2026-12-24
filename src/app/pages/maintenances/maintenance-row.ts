import type { StatusChipTone } from '../../components/core/status-chip/status-chip';
import { EXPENSE_PAID_BY_BADGES } from '../../types/expense-paid-by.types';
import type { MaintenanceListItem, MaintenanceStatus } from '../../types/maintenance.types';
import type { VehicleListItem } from '../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { daysUntil, nearDay } from '../../utils/near-day';
import { MAINTENANCE_STATUS_META } from '../../utils/status-maps';
import { maintenanceTypeName } from './maintenance-words';

/** Uma linha da lista de Manutenções pronta para o visual novo. */
export interface MaintenanceRowView {
  readonly item: MaintenanceListItem;
  readonly plate: string;
  readonly model: string;
  readonly type: string;
  readonly day: string;
  readonly next: string;
  /** "Vencida" / "Em 5 dias", só quando já passou ou está dentro de 30 dias. */
  readonly nextHint: string | null;
  /** "Pago pelo motorista"; a locadora é o normal e não aparece. */
  readonly paidBy: string | null;
  /** A linha de baixo no celular: "Corretiva, 09/12. Próxima em 21/03. Pago pelo motorista". */
  readonly note: string;
  readonly status: { readonly label: string; readonly tone: StatusChipTone };
  readonly canTransition: boolean;
}

const TONE: Record<MaintenanceStatus, StatusChipTone> = {
  SCHEDULED: 'blue',
  IN_PROGRESS: 'amber',
  DONE: 'green',
  CANCELED: 'neutral',
};

/** Concluir e cancelar só existem para agendada ou em andamento (o servidor responde 409 fora disso). */
export function canTransition(m: Pick<MaintenanceListItem, 'status'>): boolean {
  return m.status === 'SCHEDULED' || m.status === 'IN_PROGRESS';
}

function nextHint(iso: string | null, today: string): string | null {
  if (!iso) return null;
  const days = daysUntil(iso, today);
  if (days < 0) return 'Vencida';
  if (days === 0) return 'Hoje';
  return days <= 30 ? `Em ${days} ${days === 1 ? 'dia' : 'dias'}` : null;
}

export function maintenanceRowView(
  item: MaintenanceListItem,
  vehicle: VehicleListItem | undefined,
  today: string,
): MaintenanceRowView {
  const type = maintenanceTypeName(item.type);
  const day = nearDay(item.serviceDate, today);
  const paidBy = (item.paidBy && EXPENSE_PAID_BY_BADGES[item.paidBy]) || null;
  const next = item.nextServiceDate;
  return {
    item,
    plate: vehicle ? formatPlate(vehicle.plate) : '—',
    model: vehicle ? formatVehicleLabel(vehicle.brand, vehicle.model) : '',
    type,
    day,
    next: nearDay(next, today),
    nextHint: nextHint(next, today),
    paidBy,
    note: [
      `${type}, ${item.status === 'IN_PROGRESS' ? 'desde ' : ''}${day}`,
      next && `Próxima ${daysUntil(next, today) < 0 ? 'venceu' : ''} em ${nearDay(next, today)}`.replace('  ', ' '),
      paidBy,
    ]
      .filter(Boolean)
      .join('. '),
    status: { label: MAINTENANCE_STATUS_META[item.status]?.label ?? item.status, tone: TONE[item.status] ?? 'neutral' },
    canTransition: canTransition(item),
  };
}
