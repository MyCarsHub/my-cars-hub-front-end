import { type ListKpis } from '../../../components/lists/list-kpis/list-kpis';
import type { DriverCharge } from '../../../types/driver-charges.types';
import type { RentalListItemDto } from '../../../types/rental.types';
import { groupDriverCharges } from '../../../utils/driver-charges';
import { dayMonth, daysBetween, money, plural } from './driver-rental-view';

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
  const paid = known ? groups.reduce((n, g) => n + g.history.length, 0) : null;
  const next = known
    ? (groups
        .flatMap((g) => [...(g.next ? [g.next] : []), ...g.upcoming])
        .filter((c) => c.kind !== 'CAUCAO' && c.dueDate)
        .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))[0] ?? null)
    : null;
  const days = next?.dueDate ? daysBetween(today, next.dueDate) : 0;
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
      format: 'brl-cents',
      value: next?.amount ?? null,
      detail: next?.dueDate
        ? `Em ${dayMonth(next.dueDate)}, ${days === 0 ? 'hoje' : `em ${plural(days, 'dia', 'dias')}`}`
        : known
          ? 'Nenhuma em aberto'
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
