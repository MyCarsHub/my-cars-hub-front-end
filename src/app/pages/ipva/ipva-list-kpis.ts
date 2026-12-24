import { type Observable, map, shareReplay } from 'rxjs';

import { type ListKpis, partsOf } from '../../components/lists/list-kpis/list-kpis';
import type { FleetFinanceService } from '../../services/fleet-finance.service';
import { ownedErrors } from '../../services/http-errors.context';
import { formatBRL } from '../../types/dashboard.types';
import type { IpvaInstallmentStatus } from '../../types/vehicle-ipva.types';
import { shortDate } from '../../utils/fine-display';

export type IpvaTab = IpvaInstallmentStatus | '';

export const IPVA_TABS: readonly { readonly value: IpvaTab; readonly label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'PENDING', label: 'Em aberto' },
  { value: 'OVERDUE', label: 'Vencidas' },
  { value: 'PAID', label: 'Pagas' },
];

export type IpvaTotal =
  | IpvaTab
  | 'totalCents'
  | 'paidCents'
  | 'openCents'
  | 'overdueInstallments'
  | 'overdueCents';

/** The tabs count vehicles (the total of the listing), the cards come from the summary of the year. */
export function ipvaTotalSources(
  service: Pick<FleetFinanceService, 'ipvaList' | 'ipvaSummary'>,
  year: number,
): { totals: Record<IpvaTotal, Observable<number | null>>; days: Record<'nextDue', Observable<string | null>> } {
  const count = (status: IpvaInstallmentStatus) =>
    service
      .ipvaList({ year, status, page: 0, size: 1 }, ownedErrors())
      .pipe(map((res) => res.total ?? null));
  const summary = service
    .ipvaSummary(year, ownedErrors())
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));
  return {
    totals: {
      '': summary.pipe(map((s) => s.vehiclesWithIpva ?? null)),
      PENDING: count('PENDING'),
      OVERDUE: count('OVERDUE'),
      PAID: count('PAID'),
      totalCents: summary.pipe(map((s) => s.totalCents ?? null)),
      paidCents: summary.pipe(map((s) => s.paidCents ?? null)),
      openCents: summary.pipe(map((s) => s.openCents ?? null)),
      overdueInstallments: summary.pipe(map((s) => s.overdueCount ?? null)),
      overdueCents: summary.pipe(map((s) => s.overdueCents ?? null)),
    },
    days: { nextDue: summary.pipe(map((s) => s.nextDueDate)) },
  };
}

export function vehiclesText(n: number): string {
  return `${n} ${n === 1 ? 'veículo' : 'veículos'}`;
}

export function ipvaKpis(
  total: (key: IpvaTotal) => number | null,
  nextDue: string | null,
  today: string,
): ListKpis {
  const vehicles = total('');
  const paid = total('paidCents');
  const all = total('totalCents');
  const open = total('openCents');
  const overdue = total('overdueInstallments');
  const overdueCents = total('overdueCents');
  return [
    {
      key: 'total',
      label: 'Total',
      icon: 'file',
      value: all,
      format: 'brl-cents',
      detail: vehicles === null ? null : vehiclesText(vehicles),
    },
    {
      key: 'paid',
      label: 'Pago',
      icon: 'check',
      value: paid,
      format: 'brl-cents',
      detail:
        paid === null || all === null
          ? null
          : all === 0
            ? 'Nada lançado'
            : `${Math.round((paid / all) * 100)}% do total`,
      parts: partsOf(paid, all),
    },
    {
      key: 'open',
      label: 'Em aberto',
      icon: 'clock',
      date: nextDue,
      value: open,
      format: 'brl-cents',
      // The first open installment of the year may be one that is already late.
      detail:
        open === null
          ? null
          : nextDue
            ? `${nextDue < today ? 'Desde' : 'Próximo em'} ${shortDate(nextDue)}`
            : 'Nada a vencer',
    },
    {
      key: 'overdue',
      label: 'Vencidas',
      icon: 'alert',
      value: overdue,
      detail:
        overdue === null ? null : overdue === 0 ? 'Nenhuma' : overdueCents === null ? null : formatBRL(overdueCents),
    },
  ];
}
