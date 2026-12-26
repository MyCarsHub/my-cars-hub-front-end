import type { StatusChipTone } from '../../components/core/status-chip/status-chip';
import type { VehicleThumbSource } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import type { InspectionListItem, InspectionStatus } from '../../types/inspection.types';
import type { VehicleListItem } from '../../types/vehicle.types';
import { formatPlate } from '../../utils/display-format';
import { nearDay } from '../../utils/near-day';
import { inspectionStatusMeta } from '../../utils/status-maps';
import { toCardView } from './inspection-view';

/** One row of the inspection list, ready for the new look. */
export interface InspectionRowView {
  readonly id: string;
  readonly plate: string;
  readonly model: string;
  readonly driver: string;
  readonly kind: string;
  /** "19/12/2026". */
  readonly day: string;
  /** "18 de 18", or a dash when the server did not send the count. */
  readonly photos: string;
  /** Photos still missing: the count stands out, like today. */
  readonly photosMissing: boolean;
  /** The line under the chip on the phone: "Frota, 19/12", then `photosNote`. */
  readonly note: string;
  /** "18 de 18 fotos"; empty when the count is not known or the row waits for a new inspection. */
  readonly photosNote: string;
  /** "Revisar vistoria" only for the one that waits for a decision. */
  readonly action: string;
  /** The front photo of the inspection; without it, the car as it is in the fleet. */
  readonly picture: VehicleThumbSource;
  readonly status: { readonly label: string; readonly tone: StatusChipTone };
}

const TONE: Record<InspectionStatus, StatusChipTone> = {
  PENDING: 'neutral',
  SUBMITTED: 'amber',
  APPROVED: 'green',
  REJECTED: 'red',
};

export function inspectionRowView(
  item: InspectionListItem,
  car: VehicleListItem | undefined,
  today: string,
  decides = true,
): InspectionRowView {
  const card = toCardView(item);
  const day = nearDay(item.performedAt, today);
  const photos = card.photos ? `${card.photos.got} de ${card.photos.total}` : '—';
  const rejected = item.status === 'REJECTED';
  return {
    id: item.id,
    plate: formatPlate(item.vehiclePlate?.trim(), { empty: 'Veículo não identificado' }),
    model: card.model ?? '',
    driver: card.driver ?? 'Sem motorista',
    kind: card.kind,
    day: item.performedAt?.slice(0, 10).split('-').reverse().join('/') || '—',
    photos,
    photosMissing: card.photos?.incomplete ?? false,
    note: [card.kind, day === '—' ? null : day, rejected && 'aguarda nova'].filter(Boolean).join(', '),
    photosNote: card.photos && !rejected ? `${photos} fotos` : '',
    action: decides && item.status === 'SUBMITTED' ? 'Revisar vistoria' : 'Ver detalhes',
    picture: {
      photoUrl: card.frontPhotoUrl ?? car?.photoUrl ?? null,
      type: item.vehicleType ?? car?.type ?? null,
      model: item.vehicleModel ?? car?.model ?? null,
      color: item.vehicleColor ?? car?.color ?? null,
    },
    status: { label: inspectionStatusMeta(item.status).label, tone: TONE[item.status] ?? 'neutral' },
  };
}
