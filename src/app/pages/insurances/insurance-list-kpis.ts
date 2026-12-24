import { type Observable, map, shareReplay } from 'rxjs';

import { MAX_BLOCKS } from '../../components/kpi-card/kpi-drawing';
import { type ListKpis, partsOf } from '../../components/lists/list-kpis/list-kpis';
import type { FleetFinanceService } from '../../services/fleet-finance.service';
import { ownedErrors } from '../../services/http-errors.context';
import type { InsurancesService } from '../../services/insurances.service';
import type { InsuranceStatus } from '../../types/insurance.types';
import { EXPIRING_SOON_DAYS } from './insurance-options';

export type InsuranceTab = InsuranceStatus | '';

export const INSURANCE_TABS: readonly { readonly value: InsuranceTab; readonly label: string }[] = [
  { value: '', label: 'Todas' },
  { value: 'ACTIVE', label: 'Ativas' },
  { value: 'EXPIRED', label: 'Expiradas' },
  { value: 'SUSPENDED', label: 'Suspensas' },
  { value: 'CANCELLED', label: 'Canceladas' },
];

export type InsuranceTotal = InsuranceTab | 'expiring' | 'premiumCents';

/**
 * The company: its summary, and the total of the listing for the two counts the summary does not
 * have. One car: the totals of its listing and the premium of its active policy as the server sent
 * it. The summary of the company is never asked for one car.
 */
export function insuranceTotalSources(
  service: Pick<InsurancesService, 'query'>,
  fleet: Pick<FleetFinanceService, 'insurancesSummary'>,
  vehicleId: string,
): Record<InsuranceTotal, Observable<number | null>> {
  const list = (only: { status?: InsuranceStatus; expiringInDays?: number } = {}) =>
    service.query({ vehicleId: vehicleId || undefined, ...only, page: 0, size: 1 }, ownedErrors());
  const count = (only?: Parameters<typeof list>[0]) => list(only).pipe(map((res) => res.total ?? null));
  if (!vehicleId) {
    const summary = fleet
      .insurancesSummary(EXPIRING_SOON_DAYS, ownedErrors())
      .pipe(shareReplay({ bufferSize: 1, refCount: true }));
    return {
      '': count(),
      ACTIVE: summary.pipe(map((s) => s.activeCount ?? null)),
      EXPIRED: summary.pipe(map((s) => s.expiredCount ?? null)),
      SUSPENDED: count({ status: 'SUSPENDED' }),
      CANCELLED: summary.pipe(map((s) => s.cancelledCount ?? null)),
      expiring: summary.pipe(map((s) => s.expiringSoonCount ?? null)),
      premiumCents: summary.pipe(map((s) => s.premiumTotalActive ?? null)),
    };
  }
  const active = list({ status: 'ACTIVE' }).pipe(shareReplay({ bufferSize: 1, refCount: true }));
  return {
    '': count(),
    ACTIVE: active.pipe(map((res) => res.total ?? null)),
    EXPIRED: count({ status: 'EXPIRED' }),
    SUSPENDED: count({ status: 'SUSPENDED' }),
    CANCELLED: count({ status: 'CANCELLED' }),
    expiring: count({ expiringInDays: EXPIRING_SOON_DAYS }),
    // The server allows one active policy per car; if there were more, a sum would be its job.
    premiumCents: active.pipe(
      map((res) => (res.total === 0 ? 0 : res.total === 1 ? (res.content?.[0]?.premiumAmount ?? null) : null)),
    ),
  };
}

export function insuranceKpis(total: (key: InsuranceTotal) => number | null): ListKpis {
  const active = total('ACTIVE');
  const canceled = total('CANCELLED');
  const expired = total('EXPIRED');
  return [
    {
      key: 'active',
      label: 'Ativas',
      icon: 'shield',
      value: active,
      detail:
        canceled === null
          ? null
          : canceled === 0
            ? 'Nenhuma cancelada'
            : `${canceled} ${canceled === 1 ? 'cancelada' : 'canceladas'}`,
    },
    {
      key: 'premium',
      label: 'Prêmio',
      icon: 'money',
      value: total('premiumCents'),
      format: 'brl-cents',
      detail:
        active === null
          ? null
          : active === 0
            ? 'Nenhuma ativa'
            : active === 1
              ? 'Da apólice ativa'
              : `Das ${active} ativas`,
    },
    {
      key: 'expiring',
      label: 'Perto de vencer',
      icon: 'clock',
      paint: 'white',
      value: total('expiring'),
      detail: `Nos próximos ${EXPIRING_SOON_DAYS} dias`,
      parts: active !== null && active > 1 && active <= MAX_BLOCKS ? partsOf(total('expiring'), active) : null,
    },
    {
      key: 'expired',
      label: 'Expiradas',
      icon: 'alert',
      paint: 'blue',
      value: expired,
      detail: expired === null ? null : expired === 0 ? 'Nenhuma vencida' : 'Sem cobertura',
    },
  ];
}
