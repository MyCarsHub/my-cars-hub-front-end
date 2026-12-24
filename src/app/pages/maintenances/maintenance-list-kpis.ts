import { Observable, map, of, shareReplay } from 'rxjs';

import { type ListKpis, partsOf } from '../../components/lists/list-kpis/list-kpis';
import { MAX_BLOCKS } from '../../components/kpi-card/kpi-drawing';
import type { DashboardService } from '../../services/dashboard.service';
import { ownedErrors } from '../../services/http-errors.context';
import type { MaintenancesService } from '../../services/maintenances.service';
import type { GerenciaSummary } from '../../types/gerencia-summary.types';
import type { MaintenanceFilters, MaintenanceStatus } from '../../types/maintenance.types';
import { nearDay } from '../../utils/near-day';

export type MaintenanceTab = MaintenanceStatus | '';

export const MAINTENANCE_TABS: readonly { readonly value: MaintenanceTab; readonly label: string }[] = [
  { value: '', label: 'Todas' },
  { value: 'IN_PROGRESS', label: 'Em andamento' },
  { value: 'SCHEDULED', label: 'Agendadas' },
  { value: 'DONE', label: 'Concluídas' },
  { value: 'CANCELED', label: 'Canceladas' },
];

export type MaintenanceTotal = MaintenanceTab | 'open' | 'spentCents';
export type MaintenanceDay = 'inProgress' | 'scheduled' | 'done' | 'next';

type Queries = Pick<MaintenancesService, 'query'>;

const one = (service: Queries, filters: MaintenanceFilters) =>
  service.query({ ...filters, page: 0, size: 1 }, ownedErrors());

/** O resumo de um carro, pedido uma vez só para os números e os dias. */
export interface MaintenanceCar {
  readonly id: string;
  readonly summary: Observable<GerenciaSummary>;
}

/** As contagens são o total da listagem com cada situação; o dinheiro vem de quem já o calcula. */
export function maintenanceTotalSources(
  service: Queries,
  dashboard: Pick<DashboardService, 'loadOverview'>,
  car?: MaintenanceCar,
): Record<MaintenanceTotal, Observable<number | null>> {
  const count = (status: MaintenanceTab): Observable<number | null> =>
    one(service, { vehicleId: car?.id, status }).pipe(map((res) => res.total ?? null));
  return {
    '': count(''),
    IN_PROGRESS: count('IN_PROGRESS'),
    SCHEDULED: count('SCHEDULED'),
    DONE: count('DONE'),
    CANCELED: count('CANCELED'),
    open: car ? car.summary.pipe(map((s) => s.maintenances?.openCount ?? null)) : of(null),
    spentCents: car
      ? car.summary.pipe(map((s) => s.finance?.totalMaintenanceExpenseCents ?? null))
      : dashboard
          .loadOverview(undefined, undefined, ownedErrors())
          .pipe(map((s) => s?.finance?.maintenanceExpenseCents ?? null)),
  };
}

/** O dia que cada cartão conta: a primeira da situação, na ordem da data do serviço. */
export function maintenanceDaySources(
  service: Queries,
  car?: MaintenanceCar,
): Record<MaintenanceDay, Observable<string | null>> {
  const first = (status: MaintenanceStatus, sort: string): Observable<string | null> =>
    one(service, { vehicleId: car?.id, status, sort }).pipe(
      map((res) => res.content?.[0]?.serviceDate ?? null),
    );
  return {
    inProgress: car ? of(null) : first('IN_PROGRESS', 'service_date_asc'),
    scheduled: car ? of(null) : first('SCHEDULED', 'service_date_asc'),
    // Da empresa, "desde" quando; de um carro, a última.
    done: first('DONE', car ? 'service_date_desc' : 'service_date_asc'),
    next: car ? car.summary.pipe(map((s) => s.maintenances?.nextServiceDate ?? null)) : of(null),
  };
}

export function carOf(id: string, summary: Observable<GerenciaSummary>): MaintenanceCar {
  return { id, summary: summary.pipe(shareReplay({ bufferSize: 1, refCount: true })) };
}

export function maintenanceKpis(
  total: (key: MaintenanceTotal) => number | null,
  day: (key: MaintenanceDay) => string | null,
  today: string,
): ListKpis {
  const all = total('');
  const busy = total('IN_PROGRESS');
  const done = total('DONE');
  const scheduled = total('SCHEDULED');
  const since = (iso: string | null): string => `Desde ${nearDay(iso, today)}`;
  const blocks = (n: number | null) => (all !== null && all <= MAX_BLOCKS ? partsOf(n, all) : null);
  const nextDay = scheduled ? day('scheduled') : null;
  return [
    {
      key: 'inProgress',
      label: 'Na oficina',
      icon: 'wrench',
      value: busy,
      detail: busy === 0 ? 'Nenhuma agora' : day('inProgress') && since(day('inProgress')),
    },
    {
      key: 'done',
      label: 'Concluídas',
      icon: 'check',
      value: done,
      detail: done === 0 ? 'Nenhuma ainda' : day('done') && since(day('done')),
      parts: blocks(done),
    },
    {
      key: 'scheduled',
      label: 'Agendadas',
      icon: 'calendar',
      date: nextDay,
      value: scheduled,
      detail:
        scheduled === 0
          ? 'Nenhuma marcada'
          : nextDay &&
            (nextDay < today
              ? `Era para ${nearDay(nextDay, today)}`
              : `Próxima em ${nearDay(nextDay, today)}`),
      parts: blocks(scheduled),
    },
    {
      key: 'spent',
      label: 'Gasto',
      icon: 'money',
      value: total('spentCents'),
      format: 'brl-cents',
      detail: 'Últimos 30 dias',
    },
  ];
}

/** Os cartões da lista de um carro só. */
export function carMaintenanceKpis(
  total: (key: MaintenanceTotal) => number | null,
  day: (key: MaintenanceDay) => string | null,
  today: string,
): ListKpis {
  const next = day('next');
  const done = total('DONE');
  const last = done ? day('done') : null;
  const open = total('open');
  const busy = total('IN_PROGRESS');
  return [
    {
      key: 'next',
      label: 'Próxima',
      icon: 'calendar',
      value: null,
      text: next ? nearDay(next, today) : null,
      detail: next ? 'Próximo serviço' : 'Sem data marcada',
    },
    {
      key: 'done',
      label: 'Concluídas',
      icon: 'check',
      date: last,
      value: done,
      detail: done === 0 ? 'Nenhuma ainda' : last && `Última em ${nearDay(last, today)}`,
    },
    {
      key: 'open',
      label: 'Em aberto',
      icon: 'wrench',
      value: open,
      detail: busy === null ? null : busy === 0 ? 'Nada na oficina' : `${busy} na oficina`,
    },
    {
      key: 'spent',
      label: 'Gasto',
      icon: 'money',
      value: total('spentCents'),
      format: 'brl-cents',
      detail: 'Desde a compra',
    },
  ];
}
