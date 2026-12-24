import type { ResultStep } from '../../components/core/result-sheet/result-sheet';
import type { SavedMoment } from '../../components/core/result-sheet/saved-moment';
import type { VehicleThumbSource } from '../../components/vehicles/vehicle-thumb/vehicle-thumb';
import { clip } from '../../services/record-write';
import type { Maintenance, MaintenanceStatus } from '../../types/maintenance.types';
import { brlFromCents, fullDate } from '../../utils/fine-display';
import { formatPtBrNumber } from '../../utils/ptbr-number';

const WHEN: Record<MaintenanceStatus, (day: string) => string> = {
  SCHEDULED: (day) => `Agendada para ${day}`,
  IN_PROGRESS: (day) => `Em andamento desde ${day}`,
  DONE: (day) => `Feita em ${day}`,
  CANCELED: () => 'Cancelada',
};

export function maintenanceSaved(m: Maintenance, car: VehicleThumbSource | null): SavedMoment {
  const steps: ResultStep[] = [
    { icon: 'calendar', title: WHEN[m.status](fullDate(m.serviceDate)), ...(m.provider ? { detail: clip(m.provider) } : {}) },
  ];
  if (m.costCents > 0) steps.push({ icon: 'money', title: brlFromCents(m.costCents), detail: 'Custo total' });
  const next = [
    m.nextServiceDate ? `em ${fullDate(m.nextServiceDate)}` : '',
    m.nextServiceHodometer ? `aos ${formatPtBrNumber(m.nextServiceHodometer, 0)} km` : '',
  ].filter(Boolean);
  if (next.length) steps.push({ icon: 'repeat', title: 'Próxima revisão', detail: next.join(' ou ').replace(/^./, (c) => c.toUpperCase()) });
  return {
    lead: 'Manutenção salva',
    title: clip(m.description),
    vehicle: car,
    car: (car?.type ?? 'CAR') === 'CAR',
    steps,
    actionLabel: 'Ver a manutenção',
    secondaryLabel: 'Voltar para Manutenções',
  };
}
