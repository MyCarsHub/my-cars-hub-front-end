import type { IconName } from '../../components/core/icon/icon-set';
import type { WriteWords } from '../../services/record-write';
import type { Expense, ExpenseCategoryKey } from '../../types/expense.types';
import { formatPlate } from '../../utils/display-format';
import { shortDate } from '../../utils/fine-display';

/** What the delete says when it fails. */
export const EXPENSE_REMOVE: WriteWords = {
  maybe: 'O gasto pode ter sido excluído.',
  refused: 'Não foi possível excluir o gasto.',
};

const ICONS: Record<ExpenseCategoryKey, IconName> = {
  FUEL: 'car',
  TAXES_AND_FEES: 'file',
  WASHING: 'check',
  ACCOUNTING_ADMIN: 'building',
  OTHER: 'tag',
};

/** One row of the list of expenses, ready for the screen. */
export interface ExpenseRowView {
  readonly item: Expense;
  readonly id: string;
  readonly icon: IconName;
  readonly description: string;
  readonly category: string;
  /** "18/12/2026". */
  readonly day: string;
  readonly plate: string;
  /** Empty without a car. */
  readonly model: string;
  readonly cents: number;
  /** The line under the description on the phone: "Lavagem, 14/12, TST-1B11". */
  readonly note: string;
}

export function expenseRowView(item: Expense): ExpenseRowView {
  // The server sends "PLATE · brand model" already joined.
  const [plate, ...model] = item.vehicleLabel?.split(' · ') ?? [];
  const car = plate ? formatPlate(plate) : null;
  return {
    item,
    id: item.id,
    icon: ICONS[item.category as ExpenseCategoryKey] ?? ICONS.OTHER,
    description: item.description,
    category: item.categoryLabel,
    day: item.expenseDate.split('-').reverse().join('/'),
    plate: car ?? 'Locadora toda',
    model: model.join(' '),
    cents: item.amountCents,
    note: [item.categoryLabel, shortDate(item.expenseDate), car ?? 'locadora toda'].join(', '),
  };
}
