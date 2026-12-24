import type { ResultStep } from '../../components/core/result-sheet/result-sheet';
import type { SavedMoment } from '../../components/core/result-sheet/saved-moment';
import type { VehicleThumbSource } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { clip } from '../../services/record-write';
import type { VehicleIncident } from '../../types/vehicle-incident.types';
import { brlFromCents, fullDate } from '../../utils/fine-display';

/** Nunca leva dado do terceiro. `asked`: a pessoa pediu para tirar o veículo de circulação. */
export function incidentSaved(incident: VehicleIncident, asked: boolean, car: VehicleThumbSource | null): SavedMoment {
  const steps: ResultStep[] = [
    {
      icon: 'calendar',
      title: `Aconteceu em ${fullDate(incident.occurredAt)}`,
      ...(incident.location ? { detail: clip(incident.location) } : {}),
    },
  ];
  if (incident.vehicleTakenOutOfService) {
    steps.push({ icon: 'wrench', title: 'O veículo saiu de circulação', detail: 'Está em manutenção' });
  } else if (asked && incident.vehicleTakenOutOfService === false) {
    steps.push({ icon: 'alert', title: 'O veículo não foi parado', detail: 'Não estava disponível. Ajuste a situação dele' });
  }
  if (incident.estimatedCostCents) {
    steps.push({ icon: 'money', title: brlFromCents(incident.estimatedCostCents), detail: 'Custo estimado' });
  }
  return {
    lead: 'Sinistro registrado',
    title: incident.incidentTypeLabel,
    vehicle: car,
    car: (car?.type ?? 'CAR') === 'CAR',
    steps,
    actionLabel: 'Ver o sinistro',
    secondaryLabel: 'Voltar para Sinistros',
  };
}
