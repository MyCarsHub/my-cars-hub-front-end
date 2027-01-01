import { HttpContext } from '@angular/common/http';
import { Observable, map, shareReplay } from 'rxjs';

import {
  type DateRangePresetKey,
  rangeForPreset,
} from '../../components/date-range-picker/date-range-picker';
import { MAX_BLOCKS } from '../../components/kpi-card/kpi-drawing';
import { type ListKpis, partsOf } from '../../components/lists/list-kpis/list-kpis';
import type { DashboardService } from '../../services/dashboard.service';
import { OWNED_HTTP_ERRORS } from '../../services/http-errors.context';
import type { DashboardSummaryDto } from '../../types/dashboard.types';
import type { RentalStatus } from '../../types/rental.types';
import { type DueTab, isDueTab } from './due/rental-due';

/** As abas de Aluguéis: todos (`''`), cada status, os que vencem logo e os com cobrança vencida. */
export type RentalTab = RentalStatus | DueTab | 'OVERDUE' | '';

export const RENTAL_TABS: readonly { readonly value: RentalTab; readonly label: string }[] = [
  { value: '', label: 'Todos' },
  { value: 'RESERVED', label: 'Reservados' },
  { value: 'ACTIVE', label: 'Ativos' },
  { value: 'DUE_TODAY', label: 'Vencem hoje' },
  { value: 'UPCOMING', label: 'Próximos 7 dias' },
  { value: 'OVERDUE', label: 'Com atraso' },
  { value: 'COMPLETED', label: 'Concluídos' },
  { value: 'CANCELED', label: 'Cancelados' },
];

/** Quem não vê cobranças fica sem as duas abas do vencimento. */
export const rentalTabs = (seesDue: boolean) =>
  seesDue ? RENTAL_TABS : RENTAL_TABS.filter(({ value }) => !isDueTab(value));

export type RentalTotal =
  Exclude<RentalTab, DueTab> | 'received' | 'previousReceived' | 'receivable' | 'overdueCents';

/**
 * Um pedido só, o resumo do painel no mês corrente: o número daqui e o do painel são o mesmo. Um
 * campo que o back não mandou é `null` (traço), nunca zero.
 */
export function rentalTotalSources(
  dashboard: Pick<DashboardService, 'loadOverview'>,
): Record<RentalTotal, Observable<number | null>> {
  const month = rangeForPreset('monthCurrent');
  const summary = dashboard
    .loadOverview(month?.from, month?.to, new HttpContext().set(OWNED_HTTP_ERRORS, true))
    .pipe(shareReplay({ bufferSize: 1, refCount: true }));
  const read = (pick: (s: DashboardSummaryDto) => number | null | undefined) =>
    summary.pipe(map((s) => pick(s) ?? null));
  const inStatus = (status: RentalStatus) =>
    read((s) => {
      const all = s.distributions?.rentalsByStatus;
      return all ? (all.find((row) => row.status === status)?.count ?? 0) : null;
    });
  return {
    '': read((s) => s.distributions?.rentalsByStatus?.reduce((sum, row) => sum + row.count, 0)),
    RESERVED: inStatus('RESERVED'),
    ACTIVE: inStatus('ACTIVE'),
    COMPLETED: inStatus('COMPLETED'),
    CANCELED: inStatus('CANCELED'),
    OVERDUE: read((s) => s.alerts?.overdueCharges?.rentals),
    received: read((s) => s.finance?.receivedCents),
    previousReceived: read((s) => s.finance?.previousReceivedCents),
    receivable: read((s) => s.finance?.pendingChargesCents),
    overdueCents: read((s) => s.alerts?.overdueCharges?.amountCents),
  };
}

function counted(n: number | null, one: string, many: string): string | null {
  return n === null ? null : n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/** O recebido do mês contra a janela anterior do resumo, a mesma comparação do painel. */
export function receivedCaption(received: number | null, previous: number | null): string {
  if (received === null || !previous || previous < 0) return 'No mês';
  const pct = Math.round(((received - previous) / previous) * 100);
  if (pct === 0) return 'No mês, igual ao anterior';
  return `No mês, ${Math.abs(pct)}% a ${pct > 0 ? 'mais' : 'menos'}`;
}

export function rentalKpis(of: (key: RentalTotal) => number | null): ListKpis {
  const overdue = of('overdueCents');
  const all = of('');
  return [
    {
      key: 'active',
      label: 'Ativos',
      icon: 'key',
      value: of('ACTIVE'),
      detail: counted(of('RESERVED'), 'reservado', 'reservados'),
      // De todos os que a empresa já fez: com muitos a parte dos ativos não diz mais nada.
      parts: all !== null && all <= MAX_BLOCKS ? partsOf(of('ACTIVE'), all) : null,
    },
    {
      key: 'received',
      label: 'Recebido',
      icon: 'money',
      value: of('received'),
      format: 'brl-cents',
      detail: receivedCaption(of('received'), of('previousReceived')),
    },
    {
      key: 'receivable',
      label: 'A receber',
      icon: 'calendar',
      value: of('receivable'),
      format: 'brl-cents',
      detail: 'Ainda a vencer',
    },
    {
      key: 'overdue',
      label: 'Em atraso',
      icon: 'alert',
      value: overdue,
      format: 'brl-cents',
      detail: counted(of('OVERDUE'), 'aluguel', 'aluguéis'),
      parts: partsOf(of('OVERDUE'), of('ACTIVE')),
      tone: (overdue ?? 0) > 0 ? 'danger' : 'default',
    },
  ];
}

/** `custom` = as datas da folha de filtros. */
export type RentalPeriodKey = Extract<
  DateRangePresetKey,
  'monthCurrent' | 'monthPast' | 'next30d' | 'year' | 'custom'
> | '';

const PERIODS: readonly { readonly value: RentalPeriodKey; readonly label: string }[] = [
  { value: '', label: 'Todo o período' },
  { value: 'monthCurrent', label: 'Este mês' },
  { value: 'monthPast', label: 'Mês passado' },
  { value: 'next30d', label: 'Próximos 30 dias' },
  { value: 'year', label: 'Este ano' },
];

export function periodRange(key: RentalPeriodKey): { from: string; to: string } {
  return (key && rangeForPreset(key)) || { from: '', to: '' };
}

/** Qual opção do período as datas de agora são. */
export function periodKeyOf(from: string, to: string): RentalPeriodKey {
  const found = PERIODS.find(({ value }) => {
    const range = periodRange(value);
    return range.from === from && range.to === to;
  });
  return found?.value ?? 'custom';
}

const br = (iso: string): string => iso.split('-').reverse().join('/');

/** As opções; a última abre a folha e, com datas escolhidas, diz quais são. */
export function periodOptions(
  from: string,
  to: string,
): readonly { readonly value: RentalPeriodKey; readonly label: string }[] {
  let label = 'Escolher datas';
  if (periodKeyOf(from, to) === 'custom') {
    label = from && to ? `${br(from)} a ${br(to)}` : from ? `Desde ${br(from)}` : `Até ${br(to)}`;
  }
  return [...PERIODS, { value: 'custom', label }];
}
