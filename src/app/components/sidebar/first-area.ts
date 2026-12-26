import { ROUTE_ACCESS, RouteAccess } from '../../services/route-access';

interface Area {
  readonly route: string;
  readonly access: RouteAccess;
}

/**
 * The areas of the company where a person can start, in the order of the menu. `NAV_ITEMS` takes the
 * route and the access of these pages from here, and `first-area.spec.ts` holds the order to the one of
 * the menu.
 *
 * It has no label and no icon on purpose: the route guard asks for the first area, and the guard is in
 * the initial bundle, where the menu and its icons must not go.
 */
export const AREAS = {
  dashboard: { route: '/dashboard', access: ROUTE_ACCESS.dashboard },
  rentals: { route: '/alugueis', access: ROUTE_ACCESS.rentals },
  notes: { route: '/anotacoes', access: ROUTE_ACCESS.notes },
  vehicles: { route: '/veiculos', access: ROUTE_ACCESS.vehicles },
  owners: { route: '/proprietarios', access: ROUTE_ACCESS.owners },
  maintenances: { route: '/manutencoes', access: ROUTE_ACCESS.maintenances },
  inspections: { route: '/vistorias', access: ROUTE_ACCESS.inspections },
  fines: { route: '/multas', access: ROUTE_ACCESS.fines },
  incidents: { route: '/sinistros', access: ROUTE_ACCESS.incidents },
  drivers: { route: '/motoristas', access: ROUTE_ACCESS.drivers },
  expenses: { route: '/gastos', access: ROUTE_ACCESS.expenses },
  adjustments: { route: '/ajustes', access: ROUTE_ACCESS.adjustments },
  reports: { route: '/relatorios', access: ROUTE_ACCESS.reports },
  financings: { route: '/financiamentos', access: ROUTE_ACCESS.expenses },
  insurances: { route: '/seguros', access: ROUTE_ACCESS.expenses },
  ipva: { route: '/ipva', access: ROUTE_ACCESS.expenses },
} as const satisfies Record<string, Area>;

/** The first area, in the order of the menu, that a person of the team sees. */
export function firstAreaOf(admits: (access: RouteAccess) => boolean): string | null {
  return Object.values<Area>(AREAS).find(({ access }) => admits(access))?.route ?? null;
}
