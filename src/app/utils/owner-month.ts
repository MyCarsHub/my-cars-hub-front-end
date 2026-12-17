import {
  OwnerMonthStatus,
  OwnerPayoutRow,
  OwnerPayoutSummary,
  PayoutFrequency,
} from '../types/owner.types';
import { PeriodSummary } from '../types/owner-period.types';
import { periodContaining, shiftPeriod } from './payout-periods';

/**
 * O mês da lista de Proprietários montado dos períodos de cada frequência: um período entra no
 * mês em que termina (a semana de 29/12 a 04/01 conta em janeiro), e só os que já começaram.
 */
export function monthPeriodKeys(frequency: PayoutFrequency, month: string, today: string): string[] {
  if (frequency === 'MONTHLY') return month <= today.slice(0, 7) ? [month] : [];
  const first = `${month}-01`;
  const keys: string[] = [];
  let p = periodContaining(frequency, first);
  while (p.end.slice(0, 7) === month && p.start <= today) {
    keys.push(p.key);
    p = shiftPeriod(p, 1);
  }
  return keys;
}

/**
 * Soma os períodos do mês por proprietário: a repassar se nenhum período dele foi marcado,
 * parcial se só alguns, repassado quando todos os que tinham valor foram. Sem recebimento não
 * conta. Mesma regra do mês do back (`OwnerPayoutMonthDto.status`).
 */
export function monthSummary(month: string, periods: readonly PeriodSummary[]): OwnerPayoutSummary {
  const byOwner = new Map<string, OwnerPayoutRow>();
  let pendingCents = 0;
  let paidCents = 0;
  for (const summary of periods) {
    for (const r of summary.owners) {
      if (r.status === 'NOT_RECEIVED') continue;
      if (r.status === 'PENDING') pendingCents += r.totalCents;
      else paidCents += r.totalCents;
      const prev = byOwner.get(r.ownerId);
      const paidAt = r.status === 'PAID' ? r.paidOn ?? r.markedAt : null;
      byOwner.set(r.ownerId, {
        ownerId: r.ownerId,
        ownerName: r.ownerName,
        month,
        carCount: Math.max(prev?.carCount ?? 0, r.carCount),
        totalCents: (prev?.totalCents ?? 0) + r.totalCents,
        status: prev ? mergeStatus(prev.status, r.status) : r.status,
        paidAt: [prev?.paidAt ?? null, paidAt].filter((d): d is string => !!d).sort().at(-1) ?? null,
      });
    }
  }
  const owners = [...byOwner.values()];
  return {
    month,
    pendingCents,
    pendingCount: owners.filter((o) => o.status !== 'PAID').length,
    paidCents,
    paidCount: owners.filter((o) => o.status === 'PAID').length,
    ownerCount: owners.length,
    owners,
  };
}

/** Período marcado junto de período a repassar vira parcial; iguais ficam como estão. */
function mergeStatus(prev: OwnerMonthStatus, next: 'PENDING' | 'PAID'): OwnerMonthStatus {
  return prev === next ? prev : 'PARTIAL';
}
