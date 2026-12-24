import type { SavedMoment } from '../../components/core/result-sheet/saved-moment';
import { brl } from './driver-finance.calc';
import type { DriverDashboardData, LedgerItem } from './driver-finance.types';

/** Este ganho levou o dia a passar da meta. O que já estava batido antes dele não comemora de novo. */
export function reachedGoal(item: LedgerItem, data: DriverDashboardData): boolean {
  const today = data.goals?.goal ? data.goals.today : null;
  if (!today?.reached || item.type !== 'INCOME' || item.date !== data.today.date) return false;
  return today.goalCents > 0 && today.incomeCents - item.amount < today.goalCents;
}

/** "Meta do dia batida" (prancha `MdoDiaADia`), com os números de hoje que o servidor respondeu. */
export function goalReached(data: DriverDashboardData): SavedMoment {
  const { goals, today } = data;
  return {
    lead: 'Meta do dia batida',
    title: brl(today.incomeCents),
    tone: 'green',
    stepsTitle: 'O seu dia até agora',
    steps: [
      { icon: 'target', title: `A meta era ${brl(goals?.today.goalCents ?? 0)}`, detail: `Você fez ${goals?.today.percent ?? 0}% dela` },
      { icon: 'wallet', title: `Você fica com ${brl(today.profitCents)}`, detail: 'Depois dos custos de hoje' },
    ],
    actionLabel: 'Fechar',
    secondaryLabel: '',
  };
}
