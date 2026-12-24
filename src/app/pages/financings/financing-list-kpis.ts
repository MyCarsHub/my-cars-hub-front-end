import { type Observable, map, shareReplay } from 'rxjs';

import type { ListKpis } from '../../components/lists/list-kpis/list-kpis';
import type { FleetFinanceService } from '../../services/fleet-finance.service';
import { ownedErrors } from '../../services/http-errors.context';
import type { VehiclesService } from '../../services/vehicles.service';
import type { FinancingListItem, FinancingStatus } from '../../types/vehicle.types';

export type FinancingTab = FinancingStatus | '';

export const FINANCING_TABS: readonly { readonly value: FinancingTab; readonly label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'ACTIVE', label: 'Ativos' },
  { value: 'PAID_OFF', label: 'Quitados' },
];

export type FinancingTotal = FinancingTab | 'financedCents' | 'monthlyCents' | 'overdue';

/**
 * The company: its summary, and the total of the listing for "Todos". One car: the totals of its
 * listing, and the money of its active contract as the server sent it. The summary of the company is
 * never asked for one car.
 */
export function financingTotalSources(
  vehicles: Pick<VehiclesService, 'queryFleetFinancings'>,
  fleet: Pick<FleetFinanceService, 'financingsSummary'>,
  vehicleId: string,
): Record<FinancingTotal, Observable<number | null>> {
  const list = (status?: FinancingStatus) =>
    vehicles.queryFleetFinancings(
      { vehicleId: vehicleId || undefined, status, page: 0, size: 1 },
      ownedErrors(),
    );
  const all = list().pipe(map((res) => res.total ?? null));
  if (!vehicleId) {
    const summary = fleet
      .financingsSummary(ownedErrors())
      .pipe(shareReplay({ bufferSize: 1, refCount: true }));
    return {
      '': all,
      ACTIVE: summary.pipe(map((s) => s.activeCount ?? null)),
      PAID_OFF: summary.pipe(map((s) => s.paidOffCount ?? null)),
      financedCents: summary.pipe(map((s) => s.totalFinancedActive ?? null)),
      monthlyCents: summary.pipe(map((s) => s.monthlyInstallmentsActive ?? null)),
      overdue: summary.pipe(map((s) => s.overdueInstallments ?? null)),
    };
  }
  const active = list('ACTIVE').pipe(shareReplay({ bufferSize: 1, refCount: true }));
  // No active contract is zero; more than one would need a sum, and a sum is of the server.
  const ofContract = (pick: (f: FinancingListItem) => number | null) =>
    active.pipe(
      map((res) => {
        if (res.total === 0) return 0;
        const contract = res.content?.[0];
        return res.total === 1 && contract ? pick(contract) : null;
      }),
    );
  return {
    '': all,
    ACTIVE: active.pipe(map((res) => res.total ?? null)),
    PAID_OFF: list('PAID_OFF').pipe(map((res) => res.total ?? null)),
    financedCents: ofContract((f) => f.totalFinanced),
    monthlyCents: ofContract((f) => f.installmentAmount),
    overdue: ofContract((f) => f.overdueInstallments),
  };
}

export function financingKpis(total: (key: FinancingTotal) => number | null): ListKpis {
  const paidOff = total('PAID_OFF');
  const overdue = total('overdue');
  return [
    {
      key: 'active',
      label: 'Ativos',
      icon: 'file',
      value: total('ACTIVE'),
      detail:
        paidOff === null
          ? null
          : paidOff === 0
            ? 'Nenhum quitado'
            : `${paidOff} ${paidOff === 1 ? 'quitado' : 'quitados'}`,
    },
    {
      key: 'financed',
      label: 'Financiado',
      icon: 'money',
      value: total('financedCents'),
      format: 'brl-cents',
      detail: 'Contratos ativos',
    },
    {
      key: 'monthly',
      label: 'Por mês',
      icon: 'calendar',
      value: total('monthlyCents'),
      format: 'brl-cents',
      detail: 'Em parcelas',
    },
    {
      key: 'overdue',
      label: 'Vencidas',
      icon: 'alert',
      value: overdue,
      detail: overdue === null ? null : overdue === 0 ? 'Tudo em dia' : 'Nos contratos ativos',
    },
  ];
}
