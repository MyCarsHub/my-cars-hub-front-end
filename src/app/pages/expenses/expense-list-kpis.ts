import type { ListKpi, ListKpis } from '../../components/lists/list-kpis/list-kpis';
import type { Expense } from '../../types/expense.types';
import { shortDate } from '../../utils/fine-display';
import { type MonthSummary, summarize } from '../../utils/expenses-view';

const entries = (n: number) => `${n} ${n === 1 ? 'lançamento' : 'lançamentos'}`;

/**
 * The four cards of the month, from EVERY expense of it (`listMonth`) and with the sums of
 * `summarize`, the same of today's page. `null` = the month did not load: dashes.
 *
 * "Por veículo" counts the expenses instead of summing them: no one gives that sum yet.
 */
export function expenseKpis(items: readonly Expense[] | null, oneCar: boolean): ListKpis {
  const sum = items && summarize(items);
  const month: ListKpi = {
    key: 'total',
    label: 'Gastos no mês',
    icon: 'wallet',
    value: sum?.totalCents ?? null,
    format: 'brl-cents',
    detail: sum && (oneCar ? 'Deste veículo' : entries(sum.count)),
  };
  const biggest = biggestCard(sum);
  if (oneCar) return [month, countCard(sum), lastCard(items), biggest];
  return [
    month,
    {
      key: 'by-vehicle',
      label: 'Por veículo',
      icon: 'car',
      value: items?.filter((e) => e.vehicleId).length ?? null,
      detail: 'Somam no custo do carro',
    },
    {
      key: 'company-wide',
      label: 'Só da locadora',
      icon: 'building',
      value: sum?.companyWideCents ?? null,
      format: 'brl-cents',
      detail: 'Sem veículo',
    },
    biggest,
  ];
}

function biggestCard(sum: MonthSummary | null): ListKpi {
  return {
    key: 'biggest',
    label: 'Maior categoria',
    icon: 'tag',
    value: sum ? (sum.biggest?.cents ?? 0) : null,
    format: 'brl-cents',
    // The name may break after the "/" ("Contador/administrativo"), never inside a word.
    detail: sum && (sum.biggest?.label.replace('/', '/\u200b') ?? 'Sem lançamentos'),
  };
}

function countCard(sum: MonthSummary | null): ListKpi {
  return {
    key: 'count',
    label: 'Lançamentos',
    icon: 'list-checks',
    value: sum?.count ?? null,
    detail: 'No mês',
  };
}

function lastCard(items: readonly Expense[] | null): ListKpi {
  const last = items?.reduce((day, e) => (e.expenseDate > day ? e.expenseDate : day), '');
  return {
    key: 'last',
    label: 'Último gasto',
    icon: 'calendar',
    value: null,
    text: last ? shortDate(last) : null,
    detail: last === '' ? 'Nenhum no mês' : 'Data do lançamento',
  };
}
