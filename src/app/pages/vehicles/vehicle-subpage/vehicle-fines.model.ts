import type { FilterChipOption } from '../../../components/filter-chip-group/filter-chip-group';
import { groupByMonth, MonthBucket } from '../../../components/core/month-group/month-group';
import type { StatusChipTone } from '../../../components/core/status-chip/status-chip';
import type { FineListItem, FineStatus } from '../../../types/fine.types';
import { brlFromCents } from '../../../utils/fine-display';
import { fineRowStatus, shortDate } from '../../fines/fine-row';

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

/** Uma linha da lista do carro: o que a prancha mostra, já formatado. */
export interface VehicleFineRow {
  readonly id: string;
  readonly title: string;
  readonly when: string;
  readonly due: string;
  readonly amount: string;
  readonly status: { readonly label: string; readonly tone: StatusChipTone };
}

export function vehicleFineRow(fine: FineListItem, today: string): VehicleFineRow {
  return {
    id: fine.id,
    title: fine.description,
    when: `Infração em ${shortDate(fine.infractionDate)}`,
    due: fine.dueDate ? `Vence ${shortDate(fine.dueDate)}` : 'Sem vencimento',
    amount: brlFromCents(fine.amountCents),
    status: fineRowStatus(fine, today),
  };
}

/**
 * As multas do carro por mês da infração. O canto do mês diz quantas são: a soma em reais
 * seria conta feita na tela, e o dinheiro só é formatado aqui, nunca somado.
 */
export function finesByMonth(
  fines: readonly FineListItem[],
  today: string,
): (MonthBucket<VehicleFineRow> & { readonly note: string })[] {
  return groupByMonth(fines, (f) => f.infractionDate).map((bucket) => ({
    month: bucket.month,
    items: bucket.items.map((f) => vehicleFineRow(f, today)),
    note: bucket.items.length === 1 ? '1 multa' : `${bucket.items.length} multas`,
  }));
}
