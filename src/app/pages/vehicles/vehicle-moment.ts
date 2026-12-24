import type { ResultStep } from '../../components/core/result-sheet/result-sheet';
import type { SavedMoment } from '../../components/core/result-sheet/saved-moment';
import type { Vehicle } from '../../types/vehicle.types';
import { formatPlate, formatVehicleLabel } from '../../utils/display-format';
import { fullDate } from '../../utils/fine-display';
import { vehicleStatusMeta } from '../../utils/status-maps';

/** O que foi salvo junto com o veículo, depois que o servidor confirmou cada parte. */
export interface VehicleExtras {
  readonly financing: boolean;
  readonly insurance: boolean;
  readonly documents: number;
  readonly photo: boolean;
}

/** Um aviso por parte: o visual de hoje e toda edição. */
export function extraNotices(extras: VehicleExtras): string[] {
  return [
    extras.financing ? 'Financiamento adicionado ao veículo.' : '',
    extras.insurance ? 'Seguro adicionado ao veículo.' : '',
    extras.documents === 1 ? 'Documento anexado ao veículo.' : '',
    extras.documents > 1 ? `${extras.documents} documentos anexados ao veículo.` : '',
    extras.photo ? 'Foto do veículo salva.' : '',
  ].filter(Boolean);
}

/** Para quem saiu do formulário antes da resposta. */
export function savedAway(vehicle: Vehicle, created: boolean): string {
  return `Veículo ${formatPlate(vehicle.plate)} ${created ? 'cadastrado' : 'salvo'}.`;
}

export function vehicleSaved(vehicle: Vehicle, extras: VehicleExtras): SavedMoment {
  const steps: ResultStep[] = [
    { icon: 'car', title: formatPlate(vehicle.plate), detail: vehicleStatusMeta(vehicle.status).label },
  ];
  const along = [
    extras.financing ? 'financiamento' : '',
    extras.insurance ? 'seguro' : '',
    extras.documents === 1 ? '1 documento' : '',
    extras.documents > 1 ? `${extras.documents} documentos` : '',
    extras.photo ? 'foto' : '',
  ].filter(Boolean);
  if (along.length) {
    steps.push({ icon: 'check', title: 'Salvo junto', detail: along.join(', ').replace(/^./, (c) => c.toUpperCase()) });
  }
  if (vehicle.missingDetranData) {
    steps.push({ icon: 'alert', title: 'Faltam dados do documento', detail: 'Pedidos ao alugar ou consultar multas' });
  } else if (vehicle.licensingExpiration) {
    steps.push({ icon: 'calendar', title: `Licenciamento até ${fullDate(vehicle.licensingExpiration)}` });
  }
  return {
    lead: 'Veículo cadastrado',
    title: formatVehicleLabel(vehicle.brand, vehicle.model),
    vehicle,
    car: vehicle.type === 'CAR',
    steps,
    actionLabel: 'Ver o veículo',
    secondaryLabel: 'Voltar para Veículos',
  };
}
