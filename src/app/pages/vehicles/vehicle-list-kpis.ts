import { HttpContext } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { type ListKpis, partsOf } from '../../components/lists/list-kpis/list-kpis';
import type { DashboardService } from '../../services/dashboard.service';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import type { VehiclesService } from '../../services/vehicles.service';
import type { VehicleStatus } from '../../types/vehicle.types';

/** O que a página conta da frota atual (sem vendidos): a frota inteira (`''`) e cada status. */
export type FleetTotal = VehicleStatus | '';
/** `rentedPct`: a parte da frota alugada, como o painel a calcula. */
export type FleetFigure = FleetTotal | 'rentedPct';

/** As abas na ordem dos cartões: alugados, disponíveis, na oficina, e depois o que está fora de uso. */
export const FLEET_TABS: readonly { readonly value: FleetTotal; readonly label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'RENTED', label: 'Alugados' },
  { value: 'AVAILABLE', label: 'Disponíveis' },
  { value: 'MAINTENANCE', label: 'Manutenção' },
  { value: 'SINISTRO', label: 'Sinistro' },
  { value: 'INACTIVE', label: 'Inativos' },
];

export function fleetTotalSources(
  service: Pick<VehiclesService, 'count'>,
  /** `null`: a pessoa não vê o painel, e a parte da frota alugada não é pedida. */
  dashboard: Pick<DashboardService, 'loadOverview'> | null,
): Partial<Record<FleetFigure, Observable<number | null>>> {
  return {
    '': service.count(),
    AVAILABLE: service.count({ status: 'AVAILABLE' }),
    RENTED: service.count({ status: 'RENTED' }),
    MAINTENANCE: service.count({ status: 'MAINTENANCE' }),
    INACTIVE: service.count({ status: 'INACTIVE' }),
    SINISTRO: service.count({ status: 'SINISTRO' }),
    ...(dashboard && {
      rentedPct: dashboard
        .loadOverview(undefined, undefined, new HttpContext().set(OWNED_HTTP_ERRORS, true))
        .pipe(map((summary) => summary?.fleet?.utilizationPct ?? null)),
    }),
  };
}

export function fleetKpis(of: (key: FleetFigure) => number | null): ListKpis {
  const fleet = of('');
  const pct = of('rentedPct');
  return [
    { key: 'fleet', label: 'Frota', icon: 'car', value: fleet, detail: 'Carros ativos' },
    {
      key: 'rented',
      label: 'Alugados',
      icon: 'key',
      value: of('RENTED'),
      detail: pct === null ? 'Com um motorista' : `${pct}% da frota`,
      parts: partsOf(of('RENTED'), fleet),
    },
    {
      key: 'available',
      label: 'Disponíveis',
      icon: 'check',
      value: of('AVAILABLE'),
      detail: 'Prontos para alugar',
      parts: partsOf(of('AVAILABLE'), fleet),
    },
    {
      key: 'maintenance',
      label: 'Na oficina',
      icon: 'wrench',
      value: of('MAINTENANCE'),
      detail: 'Em manutenção',
      parts: partsOf(of('MAINTENANCE'), fleet),
    },
  ];
}
