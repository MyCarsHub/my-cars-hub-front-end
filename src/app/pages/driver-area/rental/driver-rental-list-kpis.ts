import { type ListKpis } from '../../../components/lists/list-kpis/list-kpis';
import type { DriverCharge } from '../../../types/driver-charges.types';
import type { RentalListItemDto } from '../../../types/rental.types';
import { groupDriverCharges } from '../../../utils/driver-charges';
import { dayMonth, daysBetween, money, plural } from './driver-rental-view';

function nextDetail(charge: DriverCharge, today: string): string {
  const due = charge.dueDate;
  if (charge.kind === 'CAUCAO')
    return due ? `Caução, vence em ${dayMonth(due)}` : 'Caução, sem data de vencimento';
  if (!due) return 'Sem data de vencimento';
  const days = daysBetween(today, due);
  return `Em ${dayMonth(due)}, ${days === 0 ? 'hoje' : `em ${plural(days, 'dia', 'dias')}`}`;
}

/**
 * The four numbers over "Meus aluguéis". Money is one charge as the server sent it, never a sum:
 * the server has no total of what the driver paid. The counts need the charges of EVERY rental;
 * with one missing (still loading, failed, or on another page) they are a dash, never a part.
 */
export function driverRentalKpis(
  rentals: readonly RentalListItemDto[],
  charges: ReadonlyMap<string, readonly DriverCharge[] | null>,
  today: string,
): ListKpis {
  const lists = rentals.map((r) => charges.get(r.id) ?? null);
  const known = lists.every((list) => list !== null);
  const groups = lists.map((list) => groupDriverCharges([...(list ?? [])], today));
  const overdue = known ? groups.reduce((n, g) => n + g.overdue.length, 0) : null;
  const paid = known
    ? groups.reduce((n, g) => n + g.history.filter((c) => c.status === 'PAID').length, 0)
    : null;
  const waiting = groups
    .flatMap((g) => [...(g.next ? [g.next] : []), ...g.upcoming])
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
  // The rent first; the caução (or one with no date) only when nothing else is waiting.
  const next = known
    ? (waiting.find((c) => c.kind !== 'CAUCAO' && c.dueDate) ?? waiting[0] ?? null)
    : null;
  const late = groups.flatMap((g) => g.overdue);
  const overdueText = !known
    ? null
    : late.length === 1 && late[0].dueDate
      ? `${money(late[0].amount)}, venceu em ${dayMonth(late[0].dueDate)}`
      : late.length
        ? 'Abra o aluguel para pagar'
        : 'Nada em atraso';
  const active = rentals.filter((r) => r.status === 'ACTIVE').length;
  return [
    {
      key: 'next',
      label: 'Próxima',
      icon: 'calendar',
      date: next?.dueDate ?? null,
      format: 'brl-cents',
      value: next?.amount ?? null,
      detail: next
        ? nextDetail(next, today)
        : known
          ? overdue
            ? 'Nenhuma a vencer'
            : 'Nenhuma em aberto'
          : null,
    },
    {
      key: 'paid',
      label: 'Já pagas',
      icon: 'check-circle',
      value: paid,
      detail: 'Cobranças de todos os aluguéis',
    },
    {
      key: 'rentals',
      label: 'Aluguéis',
      icon: 'key',
      value: rentals.length,
      detail: plural(active, 'ativo', 'ativos'),
    },
    {
      key: 'overdue',
      label: 'Atrasadas',
      icon: 'alert',
      value: overdue,
      detail: overdueText,
    },
  ];
}
