import { describe, expect, it } from 'vitest';

import { PeriodOwnerRow, PeriodSummary } from '../types/owner-period.types';
import { monthPeriodKeys, monthSummary } from './owner-month';
import { periodContaining } from './payout-periods';

describe('owner-month', () => {
  it('o mês junta os períodos que terminam nele e já começaram', () => {
    expect(monthPeriodKeys('WEEKLY', '2026-12', '2026-12-16')).toEqual([
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
    ]);
    expect(monthPeriodKeys('WEEKLY', '2026-11', '2026-12-16')).toEqual([
      '2026-10-26',
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
    ]);
    expect(monthPeriodKeys('BIWEEKLY', '2026-12', '2026-12-16')).toEqual(['2026-11-30', '2026-12-14']);
    expect(monthPeriodKeys('MONTHLY', '2026-12', '2026-12-16')).toEqual(['2026-12']);
    expect(monthPeriodKeys('MONTHLY', '2027-01', '2026-12-16')).toEqual([]);
  });

  it('soma por proprietário: parcial quando só parte foi marcada; sem recebimento não conta', () => {
    const w1 = periodContaining('WEEKLY', '2026-12-07');
    const w2 = periodContaining('WEEKLY', '2026-12-14');
    const row = (p: typeof w1, ownerId: string, totalCents: number, status: PeriodOwnerRow['status']): PeriodOwnerRow => ({
      ownerId,
      ownerName: ownerId.toUpperCase(),
      period: p,
      carCount: 1,
      totalCents,
      status,
      paidOn: status === 'PAID' ? p.end : null,
      markedAt: null, carriedFromEarlierCents: 0,
    });
    const summary = (p: typeof w1, owners: PeriodOwnerRow[]): PeriodSummary => ({
      period: p, pendingCents: 0, pendingCount: 0, paidCents: 0, paidCount: 0, ownerCount: owners.length, owners,
    });
    const s = monthSummary('2026-12', [
      summary(w1, [row(w1, 'a', 50000, 'PAID'), row(w1, 'b', 30000, 'PAID'), row(w1, 'c', 0, 'NOT_RECEIVED')]),
      summary(w2, [row(w2, 'a', 40000, 'PENDING'), row(w2, 'b', 20000, 'PAID'), row(w2, 'd', 7000, 'PENDING')]),
    ]);
    expect(s.pendingCents).toBe(47000);
    expect(s.paidCents).toBe(100000);
    expect(s.ownerCount).toBe(3);
    const a = s.owners.find((o) => o.ownerId === 'a');
    expect(a).toMatchObject({ status: 'PARTIAL', totalCents: 90000 });
    expect(s.owners.find((o) => o.ownerId === 'd')).toMatchObject({ status: 'PENDING', totalCents: 7000 });
    expect(s.owners.find((o) => o.ownerId === 'b')).toMatchObject({ status: 'PAID', totalCents: 50000, paidAt: w2.end });
    expect([s.pendingCount, s.paidCount]).toEqual([2, 1]);
  });
});
