import { Observable, map, shareReplay } from 'rxjs';

import { type ListKpis, partsOf } from '../../components/lists/list-kpis/list-kpis';
import { MAX_BLOCKS } from '../../components/kpi-card/kpi-drawing';
import type { DashboardService } from '../../services/dashboard.service';
import { ownedErrors } from '../../services/http-errors.context';
import type { MaintenancesService } from '../../services/maintenances.service';
import type { GerenciaSummary } from '../../types/gerencia-summary.types';
import type { MaintenanceStatus } from '../../types/maintenance.types';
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

/**
 * Um carro, com o resumo dele; ou a empresa, com o painel (`null` = o gasto não é pedido). `car`: as
 * mesmas contagens de um carro só, para quem não vê o resumo dele.
 */
export type MaintenanceScope =
  | { readonly id: string; readonly summary: Observable<GerenciaSummary> }
  | { readonly dashboard: Pick<DashboardService, 'loadOverview'> | null; readonly car?: string };

export interface MaintenanceSources {
  readonly totals: Partial<Record<MaintenanceTotal, Observable<number | null>>>;
  readonly days: Partial<Record<MaintenanceDay, Observable<string | null>>>;
}

/**
 * As contagens são o total da listagem com cada situação; o dinheiro vem de quem já o calcula. O
 * dia de cada cartão é o da primeira da situação na ordem pedida: a mesma resposta dá a contagem
 * e o dia, então cada situação é pedida uma vez só.
 */
export function maintenanceSources(service: Queries, scope: MaintenanceScope): MaintenanceSources {
  const car = 'id' in scope ? scope : null;
  const vehicleId = 'id' in scope ? scope.id : scope.car || undefined;
  const ask = (status: MaintenanceTab, sort?: string) =>
    service
      .query({ vehicleId, status, sort, page: 0, size: 1 }, ownedErrors())
      .pipe(shareReplay({ bufferSize: 1, refCount: true }));
  const count = (answer: ReturnType<typeof ask>) => answer.pipe(map((res) => res.total ?? null));
  const day = (answer: ReturnType<typeof ask>) =>
    answer.pipe(map((res) => res.content?.[0]?.serviceDate ?? null));

  const inProgress = ask('IN_PROGRESS', 'service_date_asc');
  const scheduled = ask('SCHEDULED', 'service_date_asc');
  // Da empresa, "desde" quando; de um carro, a última.
  const done = ask('DONE', car ? 'service_date_desc' : 'service_date_asc');
  const totals = {
    '': count(ask('')),
    IN_PROGRESS: count(inProgress),
    SCHEDULED: count(scheduled),
    DONE: count(done),
    CANCELED: count(ask('CANCELED')),
  };
  if ('id' in scope) {
    const own = scope.summary.pipe(shareReplay({ bufferSize: 1, refCount: true }));
    return {
      totals: {
        ...totals,
        open: own.pipe(map((s) => s.maintenances?.openCount ?? null)),
        spentCents: own.pipe(map((s) => s.finance?.totalMaintenanceExpenseCents ?? null)),
      },
      days: { done: day(done), next: own.pipe(map((s) => s.maintenances?.nextServiceDate ?? null)) },
    };
  }
  const spent = scope.dashboard
    ?.loadOverview(undefined, undefined, ownedErrors())
    .pipe(map((s) => s?.finance?.maintenanceExpenseCents ?? null));
  return {
    totals: spent ? { ...totals, spentCents: spent } : totals,
    days: { inProgress: day(inProgress), scheduled: day(scheduled), done: day(done) },
  };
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
      // Conta também a agendada e a em andamento com data de serviço no período.
      label: 'Custo',
      icon: 'money',
      value: total('spentCents'),
      format: 'brl-cents',
      detail: 'Últimos 30 dias, pela empresa',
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
      label: 'Custo',
      icon: 'money',
      value: total('spentCents'),
      format: 'brl-cents',
      detail: 'Desde a compra',
    },
  ];
}
