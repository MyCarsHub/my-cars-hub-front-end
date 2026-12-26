import { Observable, map, of, shareReplay } from 'rxjs';

import { type ListKpi, type ListKpis, partsOf } from '../../components/lists/list-kpis/list-kpis';
import { formatKpiNumber } from '../../components/kpi-card/kpi-card';
import { MAX_BLOCKS } from '../../components/kpi-card/kpi-drawing';
import type { FinesService } from '../../services/fines.service';
import { ownedErrors } from '../../services/http-errors.context';
import type { FineFilters, FineStatus, FineSummary } from '../../types/fine.types';
import type { GerenciaSummary } from '../../types/gerencia-summary.types';
import { type FineTileKey, fineKpiValue } from './fines-kpis';
import { shortDate } from './fine-row';

/** As abas de Multas no visual novo. "A decidir" não é situação: é o cartão dela que filtra. */
export type FineTab = FineStatus | '';

export const FINE_TABS: readonly { readonly value: FineTab; readonly label: string }[] = [
  { value: '', label: 'Todas' },
  { value: 'PENDING', label: 'Em aberto' },
  { value: 'CONTESTED', label: 'Recorridas' },
  { value: 'PAID', label: 'Pagas' },
  { value: 'CANCELED', label: 'Canceladas' },
];

/** A janela do cartão "Perto de vencer", a mesma do `dueSoon*` do resumo. */
export const DUE_SOON_DAYS = 7;

export type FineTotal =
  | FineTab
  | FineTileKey
  | 'openCount'
  | 'driverCount'
  | 'driverPaidCents'
  | 'decideCents'
  | 'dueSoonCents';

/**
 * Os números da empresa, ou de um carro. O resumo de multas é da empresa inteira: no carro ele
 * mentiria ao lado da lista. Ali o valor em aberto vem do resumo do carro, e os outros cartões
 * contam (o total da listagem, com o filtro de cada um), sem dinheiro. Quem não vê o resultado do
 * carro não pede esse resumo (`summary: null`): o valor em aberto também vira uma contagem.
 */
export function fineTotalSources(
  service: Pick<FinesService, 'query' | 'summary'>,
  car?: { readonly id: string; readonly summary: Observable<GerenciaSummary> | null },
): Record<FineTotal, Observable<number | null>> {
  const vehicleId = car?.id;
  const count = (filters: FineFilters): Observable<number | null> =>
    service
      .query({ ...filters, vehicleId, page: 0, size: 1 }, ownedErrors())
      .pipe(map((res) => res.total ?? null));
  const tabs = {
    '': count({}),
    PENDING: count({ status: 'PENDING' }),
    CONTESTED: count({ status: 'CONTESTED' }),
    PAID: count({ status: 'PAID' }),
    CANCELED: count({ status: 'CANCELED' }),
  };
  if (car) {
    const own = car.summary?.pipe(shareReplay({ bufferSize: 1, refCount: true }));
    const none = of(null);
    return {
      ...tabs,
      open: own?.pipe(map((s) => s.fines?.openAmountCents ?? null)) ?? count({ status: 'PENDING' }),
      openCount: own?.pipe(map((s) => s.fines?.openCount ?? null)) ?? none,
      driver: count({ paidBy: 'DRIVER' }),
      driverCount: none,
      driverPaidCents: none,
      decide: count({ responsibilityPending: true }),
      decideCents: none,
      dueSoon: count({ dueWithinDays: DUE_SOON_DAYS }),
      dueSoonCents: none,
    };
  }
  const summary = service.summary(ownedErrors()).pipe(shareReplay({ bufferSize: 1, refCount: true }));
  const read = (pick: (s: FineSummary) => number | null | undefined) =>
    summary.pipe(map((s) => pick(s) ?? null));
  return {
    ...tabs,
    open: read((s) => fineKpiValue('open', s)),
    openCount: read((s) => s.openCount),
    driver: read((s) => fineKpiValue('driver', s)),
    driverCount: read((s) => s.driverAssumedCount ?? s.passedToDriverCount),
    driverPaidCents: read((s) => s.driverAssumedPaidCents),
    decide: read((s) => fineKpiValue('decide', s)),
    decideCents: read((s) => s.responsibilityPendingCents),
    dueSoon: read((s) => fineKpiValue('dueSoon', s)),
    dueSoonCents: read((s) => s.dueSoonCents),
  };
}

/** O vencimento mais perto dentro da janela: o dia desenhado no cartão azul. */
export function nextDueSource(
  service: Pick<FinesService, 'query'>,
  vehicleId?: string,
): Observable<string | null> {
  const filters = { vehicleId, dueWithinDays: DUE_SOON_DAYS, sort: 'due_date_asc', size: 1 };
  return service.query(filters, ownedErrors()).pipe(map((res) => res.content?.[0]?.dueDate ?? null));
}

const money = (cents: number): string => formatKpiNumber('brl-cents', cents);
const fines = (n: number): string => (n === 1 ? '1 multa' : `${n} multas`);

/** Os quatro cartões, que também filtram a lista (`active` = o que está filtrando agora). */
export function fineKpis(
  total: (key: FineTotal) => number | null,
  active: FineTileKey | null,
  nextDue: string | null,
  oneCar: boolean,
  /** De um carro, sem o valor em aberto (ver `fineTotalSources`). */
  onlyCounts = false,
): ListKpis {
  const decide = total('decide');
  const decideCents = total('decideCents');
  const soon = total('dueSoon');
  const soonCents = total('dueSoonCents');
  const open = total('openCount');
  const day = nextDue && soon ? shortDate(nextDue) : null;
  const card = (key: FineTileKey, rest: Omit<ListKpi, 'key' | 'value' | 'selected'>): ListKpi => ({
    key,
    value: total(key),
    selected: key === active,
    ...((key === 'open' && !onlyCounts) || (key === 'driver' && !oneCar)
      ? { format: 'brl-cents' as const }
      : {}),
    ...rest,
  });
  return [
    card('open', {
      label: 'Em aberto',
      icon: 'receipt',
      detail: onlyCounts ? 'Falta pagar' : open === null ? null : fines(open),
    }),
    card('driver', {
      label: 'Com motorista',
      icon: 'user',
      detail: oneCar ? 'Repassadas' : driverDetail(total('driverCount'), total('driverPaidCents')),
    }),
    card('decide', {
      label: 'A decidir',
      icon: 'clock',
      detail:
        decide === null
          ? null
          : decide > 0 && decideCents !== null
            ? money(decideCents)
            : decide > 0
              ? 'Falta decidir quem paga'
              : 'Quem paga',
      // No desenho da empresa o azul é do vencimento que chega.
      ...(oneCar ? {} : { paint: 'white' as const }),
    }),
    card('dueSoon', {
      label: 'Perto de vencer',
      icon: 'alert',
      date: day ? nextDue : null,
      detail:
        soon === null
          ? null
          : soon === 0
            ? `Nos próximos ${DUE_SOON_DAYS} dias`
            : [soonCents === null ? null : money(soonCents), day && `em ${day}`]
                .filter(Boolean)
                .join(', ') || `Nos próximos ${DUE_SOON_DAYS} dias`,
      parts: !oneCar && open !== null && open <= MAX_BLOCKS ? partsOf(soon, open) : null,
      ...(oneCar ? {} : { paint: 'blue' as const }),
    }),
  ];
}

/** "3 multas repassadas"; com parte já paga, "3 multas, R$ 130,16 já pagos" (a barra de antes). */
function driverDetail(count: number | null, paidCents: number | null): string | null {
  if (count === null) return null;
  if (paidCents) return `${fines(count)}, ${money(paidCents)} já pagos`;
  return `${fines(count)} ${count === 1 ? 'repassada' : 'repassadas'}`;
}
