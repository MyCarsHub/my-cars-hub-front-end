import { describe, expect, it } from 'vitest';

import type { Owner, OwnerPayoutRow, PeriodBreakdown } from '../types/owner.types';
import type { PeriodSummary } from '../types/owner-period.types';
import { payoutState, periodChip, stateLine } from './owner-payout-now';
import { monthPage, overviewKpis, overviewRows, periodOptions, periodPage } from './owners-overview';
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
    expect(breakdownView(p({ status: 'PAID', differenceCents: -8000 }), TODAY).later).toMatch(/^Entrou depois: menos R\$\s80,00/);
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
    expect(page.rows[0]).toMatchObject({ status: 'PARTIAL', ready: [{ totalCents: 8000, partial: true }] });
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

  it('o valor digitado no Pix vence o calculado', () => {
    const paid = { ...summary({}).owners[0], paidAmountCents: 44000 };
    expect(periodPage(summary({ owners: [paid] }), TODAY).rows[0].cents).toBe(44000);
  });

  it('back anterior: os números de antes', () => {
    expect(periodPage(summary({ pendingCents: 100 }), TODAY).pendingCents).toBe(100);
  });
});

describe('a lista do mês', () => {
  const owner = { id: 'o1', fullName: 'Olívia', payoutFrequency: 'WEEKLY', vehicleCount: 1 } as Owner;
  const row = (over: Partial<OwnerPayoutRow>, periods: PeriodBreakdown[]) => {
    const r: OwnerPayoutRow = {
      ownerId: 'o1', ownerName: 'Olívia', month: '2026-12', carCount: 1, totalCents: 53000, status: 'PARTIAL', paidAt: null,
      carriedFromEarlierCents: 0, openCents: 8000, periods, ...over,
    };
    const page = monthPage(
      { month: '2026-12', pendingCents: 0, pendingCount: 0, paidCents: 0, paidCount: 0, ownerCount: 1, owners: [r] },
      [owner], TODAY,
    );
    return overviewRows([owner], '', '2026-12', page, null)[0];
  };
  const part = p({ status: 'PARTIAL', totalCents: 53000, differenceCents: 8000, paidAmountCents: 45000 });

  it('pago em parte: o valor pago e os R$ 80,00 que faltam, ditos uma vez só', () => {
    const got = row({ paidAmountCents: 45000, toPayCents: 8000 }, [part]);
    expect(got.cents).toBe(45000);
    expect(got.chip?.label).toBe('Pago em parte');
    expect(got.readyText).toMatch(/^Falta a diferença de .*, R\$\s80,00$/);
    expect(got.note).toBe('Período de dezembro');
  });

  it('a semana que falta ainda corre, ou faltam duas: o total que falta segue na linha', () => {
    const paid = p({ key: '2026-12-14', start: '2026-12-14', end: '2026-12-20', status: 'PAID', paidAmountCents: 45000 });
    expect(row({ paidAmountCents: 45000, toPayCents: 45000 }, [paid, p()]).note).toMatch(/^falta R\$\s450,00$/);
    const due = (start: string, end: string) => p({ key: start, start, end, totalCents: 20000 });
    const two = row({ paidAmountCents: 45000, toPayCents: 40000 }, [paid, due('2026-12-07', '2026-12-13'), due('2026-12-21', '2026-12-27')]);
    expect(two.note).toMatch(/^falta R\$\s400,00$/);
  });

  it('servidor sem o valor pago: o total de antes', () => {
    expect(row({}, [{ ...part, paidAmountCents: undefined }]).cents).toBe(53000);
  });

  it('sem marca no mês o zero do servidor não vira "R$ 0,00"', () => {
    expect(row({ status: 'PENDING', paidAmountCents: 0 }, [p({ end: '2026-12-29', paidAmountCents: null })]).cents).toBe(53000);
  });

  it('uma semana paga e outra igual a marcar: a linha ainda diz qual falta', () => {
    const got = row({ totalCents: 90000, openCents: 45000, paidAmountCents: 45000 }, [
      p({ key: '2026-12-14', start: '2026-12-14', end: '2026-12-20', status: 'PAID', paidAmountCents: 45000 }),
      p({ key: '2026-12-21', start: '2026-12-21', end: '2026-12-27', paidAmountCents: null }),
    ]);
    expect(got.cents).toBe(45000);
    expect(got.readyText).toMatch(/^Falta marcar 21\/12 a 27\/12, R\$\s450,00/);
  });
});

describe('os totais do topo', () => {
  const owner = { id: 'o1', fullName: 'Olívia', payoutFrequency: 'WEEKLY', vehicleCount: 1, complete: true } as Owner;
  const period = { key: p().key, frequency: 'WEEKLY' as const, start: p().start, end: p().end };
  const base = { pendingCents: 100, pendingCount: 5, paidCents: 45000, paidCount: 1, ownerCount: 1 };
  /** De propósito nada fecha com nada: cada número é o do back. */
  const fresh = { paidAmountCents: 44000, toPayCents: 8100, toPayCount: 3 };
  const top = (page: ReturnType<typeof periodPage>) => {
    const [pending, paid] = overviewKpis([owner], '', page, period, true);
    return [pending.value, pending.detail, paid.value];
  };
  const week = (over: object) => periodPage({ ...base, period, owners: [], complementDueCents: 8000, ...over }, TODAY);
  const month = (over: object) => monthPage({ ...base, month: '2026-12', owners: [], ...over }, [owner], TODAY);

  it.each([['período', week], ['mês', month]] as const)('%s: o que falta, a quantos e o que foi pago, sem soma na tela', (_, page) => {
    expect(top(page(fresh))).toEqual([8100, 'Para 3 proprietários', 44000]);
  });

  it('back anterior: como era', () => {
    expect(top(week({}))).toEqual([8100, 'Ninguém a pagar', 45000]);
    expect(top(month({}))).toEqual([100, 'Ninguém a pagar', 45000]);
  });
});

it('o seletor de semanas cabe no celular: sem o ano nas recentes, com ele na mais antiga', () => {
  const week = (start: string, end: string) => ({ key: start, frequency: 'WEEKLY' as const, start, end });
  const recent = periodOptions(week('2026-12-28', '2027-01-03'), TODAY);
  expect(recent[0].label).toBe('28/12 a 03/01');
  const old = periodOptions(week('2025-12-29', '2026-01-04'), TODAY);
  expect(old[old.length - 1].label).toBe('29/12/2025 a 04/01/2026');
});
