import { describe, expect, it } from 'vitest';

import type { Owner, PeriodBreakdown } from '../types/owner.types';
import type { PeriodSummary } from '../types/owner-period.types';
import { payoutState, periodChip, stateLine } from './owner-payout-now';
import { overviewRows, periodPage } from './owners-overview';
import { breakdownView } from './period-breakdown';

const TODAY = '2026-12-30';
const p = (over: Partial<PeriodBreakdown> = {}): PeriodBreakdown => ({
  key: '2026-12-28', start: '2026-12-28', end: '2027-01-03', status: 'PENDING', totalCents: 45000, paidOn: null,
  carriedCents: 0, ownCents: 45000, paidInKey: null, paidInStart: null, paidInEnd: null, differenceCents: null, ...over,
});

describe('o estado de um período de repasse', () => {
  it.each([
    ['corre e já tem valor', {}, 'early'],
    ['corre, num back que só marca depois do fim', { differenceCents: undefined }, 'open'],
    ['corre e nada entrou', { totalCents: 0 }, 'open'],
    ['terminou sem marca', { end: '2026-12-29' }, 'ready'],
    ['repassado antes, chegou mais', { status: 'PARTIAL', differenceCents: 8000 }, 'partial'],
    ['a mesma coisa numa linha que diz PAID', { status: 'PAID', differenceCents: 8000 }, 'partial'],
    ['repassado, e o que chegou é contra o proprietário', { status: 'PAID', differenceCents: -8000 }, 'paid'],
  ] as const)('%s', (_, over, state) => {
    expect(payoutState(p(over), TODAY)).toBe(state);
  });

  it('as palavras', () => {
    expect(periodChip(p({ status: 'PARTIAL', differenceCents: 8000 }), TODAY).label).toBe('Pago em parte');
    expect(stateLine(p({ status: 'PARTIAL', differenceCents: 8000 }), 'partial', null)).toMatch(/Chegou mais R\$\s80,00/);
    expect(breakdownView(p({ status: 'PAID', differenceCents: -8000 }), TODAY).later).toMatch(/entrou depois: menos R\$\s80,00/);
    expect(breakdownView(p({ status: 'PAID' }), TODAY).later).toBeNull();
  });
});

describe('a lista do ritmo', () => {
  const summary = (over: Partial<PeriodSummary>): PeriodSummary => ({
    period: { key: p().key, frequency: 'WEEKLY', start: p().start, end: p().end },
    pendingCents: 0, pendingCount: 0, paidCents: 45000, paidCount: 1, ownerCount: 1,
    owners: [{
      ownerId: 'o1', ownerName: 'Olívia', period: { key: p().key, frequency: 'WEEKLY', start: p().start, end: p().end },
      carCount: 1, totalCents: 45000, amountDueCents: 45000, status: 'PAID', paidOn: '2026-12-29', markedAt: null,
      carriedFromEarlierCents: 0, differenceCents: 8000,
    }],
    ...over,
  });

  it('a diferença entra no que falta repassar e a linha paga só ela', () => {
    const page = periodPage(summary({ complementDueCents: 8000, complementDueCount: 1 }), TODAY);
    expect(page.pendingCents).toBe(8000);
    expect(page.rows[0]).toMatchObject({ status: 'PARTIAL', chipLabel: 'Pago em parte', ready: [{ totalCents: 8000, partial: true }] });
  });

  it('pago em parte: o valor pago na linha e "Falta R$ 80,00", uma vez só', () => {
    const owner = { id: 'o1', fullName: 'Olívia', payoutFrequency: 'WEEKLY', vehicleCount: 1 } as Owner;
    const [row] = overviewRows([owner], 'WEEKLY', '2026-12', periodPage(summary({}), TODAY), null);
    expect(row.cents).toBe(45000);
    expect(row.readyText).toMatch(/^Falta R\$\s80,00$/);
    expect(row.note).not.toContain('80,00');

    // Com um repasse anterior a marcar, a linha de baixo é dele: o que falta deste não some.
    const before = { ...summary({}), owners: [{ ...summary({}).owners[0], period: { key: '2026-12-21', frequency: 'WEEKLY' as const, start: '2026-12-21', end: '2026-12-27' }, status: 'PENDING' as const, paidOn: null, differenceCents: null }] };
    const [both] = overviewRows([owner], 'WEEKLY', '2026-12', periodPage(summary({}), TODAY), periodPage(before, TODAY));
    expect(both.readyText).toMatch(/^Falta marcar 21\/12 a 27\/12/);
    expect(both.note).toMatch(/, falta R\$\s80,00$/);
  });

  it('back anterior: os números de antes', () => {
    expect(periodPage(summary({ pendingCents: 100 }), TODAY).pendingCents).toBe(100);
  });
});
