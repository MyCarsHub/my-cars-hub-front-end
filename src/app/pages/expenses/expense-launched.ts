import { inject } from '@angular/core';
import { Router } from '@angular/router';

import { ExpensesService } from '../../services/expenses.service';
import { ownedErrors } from '../../services/http-errors.context';
import { NotificationService } from '../../services/notification.service';
import { RecordWrites, WriteWords } from '../../services/record-write';
import { injectSameSession } from '../../services/still-here';
import type { Expense } from '../../types/expense.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { monthName, monthOf } from '../../utils/expenses-view';
import { brlFromCents } from '../../utils/fine-display';

const LIST = '/gastos';
const UNDO_WORDS: WriteWords = {
  maybe: 'O gasto pode ter sido excluído.',
  refused: 'Não foi possível desfazer o gasto.',
};

/**
 * O fim de um gasto novo no visual novo (prancha `PopGasto`): a lista e o aviso com "Desfazer", que
 * exclui o que acabou de ser lançado. O aviso vive mais que a tela do formulário. Criar num contexto
 * de injeção.
 */
export function injectExpenseLaunched(): (expense: Expense) => void {
  const expenses = inject(ExpensesService);
  const notifications = inject(NotificationService);
  const router = inject(Router);
  const writes = new RecordWrites();
  const since = injectSameSession();

  // A lista só lê ao abrir: se é ela que está na tela, abre de novo.
  const refreshList = async () => {
    if (router.url.split('?')[0] !== LIST) return;
    await router.navigateByUrl(`${LIST}/novo`, { skipLocationChange: true });
    await router.navigate([LIST]);
  };
  const undo = (expense: Expense) => {
    const same = since();
    const name = `Gasto de ${brlFromCents(expense.amountCents)}`;
    expenses.remove(expense.id, ownedErrors()).subscribe({
      next: () => {
        if (!same()) return;
        notifications.success(`${name} desfeito.`);
        void refreshList();
      },
      error: (err: unknown) => {
        if (same()) notifications.error(`${name}: ${writes.failure(err, UNDO_WORDS)}`);
      },
    });
  };
  return (expense) => {
    const month = monthOf(expense.expenseDate);
    // A lista abre no mês de hoje: um gasto de outro mês diz onde está.
    const where = month === monthOf(todayInBusinessTz()) ? '' : ` em ${monthName(month)}`;
    const message = `Gasto de ${brlFromCents(expense.amountCents)} lançado${where}.`;
    notifications.push('success', message, undefined, { label: 'Desfazer', run: () => undo(expense) });
  };
}
