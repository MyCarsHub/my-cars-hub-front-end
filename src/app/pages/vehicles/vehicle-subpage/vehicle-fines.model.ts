import type { FilterChipOption } from '../../../components/filter-chip-group/filter-chip-group';
import { groupByMonth, MonthBucket } from '../../../components/core/month-group/month-group';
import type { FineListItem, FineStatus } from '../../../types/fine.types';
import { FineRowView, fineRowView } from '../../fines/fine-row';
import { fineDriverId } from '../../fines/responsibility/fine-responsibility';

/** Os chips da prancha VdMultas: Todas, Em aberto, Em recurso, Pagas. */
export type VehicleFinesFilter = 'ALL' | Extract<FineStatus, 'PENDING' | 'CONTESTED' | 'PAID'>;

export const VEHICLE_FINES_FILTERS: readonly VehicleFinesFilter[] = [
  'ALL',
  'PENDING',
  'CONTESTED',
  'PAID',
];

const FILTER_LABEL: Record<VehicleFinesFilter, string> = {
  ALL: 'Todas',
  PENDING: 'Em aberto',
  CONTESTED: 'Em recurso',
  PAID: 'Pagas',
};

/** As contagens vêm do `total` que o servidor devolve para cada situação; `null` = não leu. */
export type VehicleFinesCounts = Readonly<Record<VehicleFinesFilter, number | null>>;

export function filterOptions(
  counts: VehicleFinesCounts | null,
): FilterChipOption<VehicleFinesFilter>[] {
  return VEHICLE_FINES_FILTERS.map((value) => ({
    value,
    label: FILTER_LABEL[value],
    count: counts?.[value] ?? null,
  }));
}

/**
 * As multas do carro por mês da infração. O canto do mês diz quantas são: a soma em reais
 * seria conta feita na tela, e o dinheiro só é formatado aqui, nunca somado.
 */
export function finesByMonth(
  fines: readonly FineListItem[],
  driverNames: ReadonlyMap<string, string>,
  today: string,
): (MonthBucket<FineRowView> & { readonly note: string })[] {
  return groupByMonth(fines, (f) => f.infractionDate).map((bucket) => ({
    month: bucket.month,
    // A mesma linha da lista de Multas: o motorista vem do aluguel na data, senão da multa.
    items: bucket.items.map((f) => {
      const driverId = fineDriverId(f);
      return fineRowView(
        f,
        undefined,
        driverId ? (driverNames.get(driverId) ?? null) : null,
        today,
      );
    }),
    note: bucket.items.length === 1 ? '1 multa' : `${bucket.items.length} multas`,
  }));
}
