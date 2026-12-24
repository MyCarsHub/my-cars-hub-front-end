import type { StatusChipTone } from '../../components/core/status-chip/status-chip';
import type { ListKpis } from '../../components/lists/list-kpis/list-kpis';
import type {
  Adjustment,
  AdjustmentStatusCounts,
  AdjustmentStatusFilter,
  AdjustmentSummary,
} from '../../types/adjustment.types';
import { adjustmentStatusMeta, brDate } from '../../utils/adjustments-view';
import { formatPersonName } from '../../utils/display-format';
import { shortDate } from '../../utils/fine-display';

export const ADJUSTMENT_TABS: readonly {
  readonly value: AdjustmentStatusFilter;
  readonly label: string;
  readonly count: keyof AdjustmentStatusCounts;
}[] = [
  { value: 'ALL', label: 'Todos', count: 'all' },
  { value: 'PENDING', label: 'Pendentes', count: 'pending' },
  { value: 'OVERDUE', label: 'Atrasados', count: 'overdue' },
  { value: 'PAID', label: 'Pagos', count: 'paid' },
  { value: 'CANCELED', label: 'Cancelados', count: 'canceled' },
];

/** One row of the list of adjustments, ready for the screen. */
export interface AdjustmentRowView {
  readonly item: Adjustment;
  readonly id: string;
  readonly driver: string;
  readonly description: string;
  readonly cents: number;
  /** "18/12/2026". */
  readonly due: string;
  /** Beside the chip on the phone: "Venceu em 18/12". */
  readonly note: string;
  readonly status: { readonly label: string; readonly tone: StatusChipTone };
  readonly canCopyPix: boolean;
}

export function adjustmentRowView(item: Adjustment, today: string): AdjustmentRowView {
  const status = adjustmentStatusMeta(item.status, item.dueDate, today);
  return {
    item,
    id: item.id,
    driver: formatPersonName(item.driverName),
    description: item.description,
    cents: item.amountCents,
    due: brDate(item.dueDate),
    note: dueNote(item.dueDate, status.open, today),
    status,
    canCopyPix: item.pixAvailable && !!item.rentalId && !!item.chargeId && status.open,
  };
}

function dueNote(due: string, open: boolean, today: string): string {
  if (open && due === today) return 'Vence hoje';
  const verb = !open ? 'Vencia' : due < today ? 'Venceu' : 'Vence';
  return `${verb} em ${shortDate(due)}`;
}

const adjustments = (n: number) => `${n} ${n === 1 ? 'ajuste' : 'ajustes'}`;

/**
 * The four cards of the month, all from the `summary` of the server; `null` = it did not answer.
 * The order of colours is the drawing's: "Atrasados" is the dark card and "Motoristas" the blue one.
 *
 * `toReceive*` leaves the overdue ones out, so the words say "a vencer".
 */
export function adjustmentKpis(s: AdjustmentSummary | null): ListKpis {
  return [
    {
      key: 'to-receive',
      label: 'A receber',
      icon: 'clock',
      value: s?.toReceiveCents ?? null,
      format: 'brl-cents',
      detail: s && (s.toReceiveCount ? `${s.toReceiveCount} a vencer` : 'Nada a vencer'),
    },
    {
      key: 'received',
      label: 'Recebido',
      icon: 'check',
      value: s?.receivedCents ?? null,
      format: 'brl-cents',
      detail: s && (s.receivedCount ? `No mês, ${adjustments(s.receivedCount)}` : 'Nenhum pago no mês'),
    },
    {
      key: 'overdue',
      label: 'Atrasados',
      icon: 'alert',
      value: s?.overdueCents ?? null,
      format: 'brl-cents',
      detail: s && (s.overdueCount ? adjustments(s.overdueCount) : 'Nenhum atrasado'),
      paint: 'white',
    },
    {
      key: 'drivers',
      label: 'Motoristas',
      icon: 'user',
      value: s?.toReceiveDrivers ?? null,
      detail: 'Com ajuste a vencer',
      paint: 'blue',
    },
  ];
}
