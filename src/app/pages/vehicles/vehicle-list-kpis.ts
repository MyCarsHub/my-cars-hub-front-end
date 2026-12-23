import { Observable } from 'rxjs';

import type { ListKpis } from '../../components/lists/list-kpis/list-kpis';
import type { VehiclesService } from '../../services/vehicles.service';
import type { VehicleStatus } from '../../types/vehicle.types';

/** O que a página conta da frota atual (sem vendidos): a frota inteira (`''`) e cada status. */
export type FleetTotal = VehicleStatus | '';

/** As abas na ordem dos cartões: alugados, disponíveis, na oficina, e o que está fora de uso. */
export const FLEET_TABS: readonly { readonly value: FleetTotal; readonly label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'RENTED', label: 'Alugados' },
  { value: 'AVAILABLE', label: 'Disponíveis' },
  { value: 'MAINTENANCE', label: 'Na oficina' },
  { value: 'INACTIVE', label: 'Inativos' },
  { value: 'SINISTRO', label: 'Sinistro' },
];

export function fleetTotalSources(
  service: Pick<VehiclesService, 'count'>,
): Record<FleetTotal, Observable<number>> {
  return {
    '': service.count(),
    AVAILABLE: service.count({ status: 'AVAILABLE' }),
    RENTED: service.count({ status: 'RENTED' }),
    MAINTENANCE: service.count({ status: 'MAINTENANCE' }),
    INACTIVE: service.count({ status: 'INACTIVE' }),
    SINISTRO: service.count({ status: 'SINISTRO' }),
  };
}

export function fleetKpis(of: (key: FleetTotal) => number | null): ListKpis {
  const fleet = of('');
  const rented = of('RENTED');
  return [
    { key: 'fleet', label: 'Frota', glyph: 'car', value: fleet, detail: 'Carros ativos' },
    {
      key: 'rented',
      label: 'Alugados',
      glyph: 'key',
      value: rented,
      detail: 'Com um motorista',
      parts: rented !== null && fleet !== null ? { done: rented, of: fleet } : null,
    },
    {
      key: 'available',
      label: 'Disponíveis',
      glyph: 'check',
      value: of('AVAILABLE'),
      detail: 'Para alugar',
    },
    {
      key: 'maintenance',
      label: 'Na oficina',
      glyph: 'wrench',
      value: of('MAINTENANCE'),
      detail: 'Em manutenção',
    },
  ];
}
