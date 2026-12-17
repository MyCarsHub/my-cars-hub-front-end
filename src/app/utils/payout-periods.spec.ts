import { describe, expect, it } from 'vitest';

import { PeriodStatement } from '../types/owner-period.types';
import {
  canMarkPeriod,
  defaultFrequency,
  dueEvery,
  frequencyTabs,
  hasNextPeriod,
  isPeriodKey,
  periodChip,
  periodContaining,
  periodFromKey,
  periodRange,
  periodTitle,
  shiftPeriod,
  statementFileName,
  statementMath,
  statementSummary,
  rentalTerms,
  settledLater,
} from './payout-periods';

describe('payout-periods: navegação por frequência', () => {
  it('semanal: segunda a domingo, chave = a segunda', () => {
    // 2026-12-13 é domingo: pertence à semana que começou na segunda 07/12.
    expect(periodContaining('WEEKLY', '2026-12-13')).toEqual({
      key: '2026-12-07',
      frequency: 'WEEKLY',
      start: '2026-12-07',
      end: '2026-12-13',
    });
    expect(periodContaining('WEEKLY', '2026-12-14').key).toBe('2026-12-14');
  });

  it('semanal: anda uma semana para cada lado, inclusive na virada do ano', () => {
    const week = periodContaining('WEEKLY', '2026-12-30');
    expect(week.key).toBe('2026-12-28');
    expect(shiftPeriod(week, 1)).toMatchObject({ key: '2027-01-04', end: '2027-01-10' });
    expect(shiftPeriod(week, -1)).toMatchObject({ key: '2026-12-21', end: '2026-12-27' });
    expect(shiftPeriod(week, -3).key).toBe('2026-12-07');
  });

  it('quinzenal: blocos de 14 dias desde a segunda 01/01/2024, como o back', () => {
    expect(periodContaining('BIWEEKLY', '2024-01-01').key).toBe('2024-01-01');
    expect(periodContaining('BIWEEKLY', '2024-01-14')).toMatchObject({ key: '2024-01-01', end: '2024-01-14' });
    expect(periodContaining('BIWEEKLY', '2024-01-15').key).toBe('2024-01-15');
    // 2026-12-16 está 1080 dias depois da época = 77·14 + 2: o bloco começou em 14/12.
    const fortnight = periodContaining('BIWEEKLY', '2026-12-16');
    expect(fortnight).toMatchObject({ key: '2026-12-14', end: '2026-12-27' });
    expect(shiftPeriod(fortnight, 1).key).toBe('2026-12-28');
    expect(shiftPeriod(fortnight, -1).key).toBe('2026-11-30');
    // Antes da época também alinha (divisão para baixo).
    expect(periodContaining('BIWEEKLY', '2023-12-31').key).toBe('2023-12-18');
  });

  it('mensal: chave yyyy-MM, fim no último dia (bissexto incluído)', () => {
    expect(periodContaining('MONTHLY', '2028-02-10')).toEqual({
      key: '2028-02',
      frequency: 'MONTHLY',
      start: '2028-02-01',
      end: '2028-02-29',
    });
    expect(shiftPeriod(periodFromKey('MONTHLY', '2026-12'), 1).key).toBe('2027-01');
    expect(shiftPeriod(periodFromKey('MONTHLY', '2026-01'), -1).key).toBe('2025-12');
  });

  it('não avança para período que ainda não começou', () => {
    const today = '2026-12-16';
    expect(hasNextPeriod(periodContaining('WEEKLY', today), today)).toBe(false);
    expect(hasNextPeriod(shiftPeriod(periodContaining('WEEKLY', today), -1), today)).toBe(true);
    expect(hasNextPeriod(periodContaining('MONTHLY', today), today)).toBe(false);
    expect(hasNextPeriod(periodFromKey('MONTHLY', '2026-11'), today)).toBe(true);
  });

  it('marca só depois que o período termina', () => {
    expect(canMarkPeriod({ end: '2026-12-13' }, '2026-12-16')).toBe(true);
    expect(canMarkPeriod({ end: '2026-12-16' }, '2026-12-16')).toBe(false);
    expect(canMarkPeriod({ end: '2026-12-20' }, '2026-12-16')).toBe(false);
  });

  it('chave válida só quando é o início do período da frequência', () => {
    expect(isPeriodKey('WEEKLY', '2026-12-07')).toBe(true);
    expect(isPeriodKey('WEEKLY', '2026-12-08')).toBe(false);
    expect(isPeriodKey('BIWEEKLY', '2026-12-14')).toBe(true);
    expect(isPeriodKey('BIWEEKLY', '2026-12-07')).toBe(false);
    expect(isPeriodKey('MONTHLY', '2026-12')).toBe(true);
    expect(isPeriodKey('MONTHLY', '2026-13')).toBe(false);
    expect(isPeriodKey('WEEKLY', null)).toBe(false);
    expect(isPeriodKey('WEEKLY', 'lixo')).toBe(false);
  });

  it('títulos: semana, quinzena e mês; ano só quando o período cruza o réveillon', () => {
    expect(periodTitle(periodContaining('WEEKLY', '2026-12-10'))).toBe('Semana de 07/12 a 13/12');
    expect(periodTitle(periodContaining('BIWEEKLY', '2026-12-10'))).toBe('Quinzena de 30/11 a 13/12');
    expect(periodTitle(periodContaining('MONTHLY', '2026-12-10'))).toBe('Dezembro de 2026');
    expect(periodRange(periodContaining('WEEKLY', '2026-12-30'))).toBe('28/12/2026 a 03/01/2027');
    // Mês parcial (troca de frequência): mostra as datas.
    expect(
      periodTitle({ key: '2026-12-10', frequency: 'MONTHLY', start: '2026-12-10', end: '2026-12-31' }),
    ).toBe('10/12 a 31/12');
  });

  it('abas: só as frequências em uso; a padrão é a com mais proprietários', () => {
    const tabs = frequencyTabs([
      { payoutFrequency: 'MONTHLY' },
      { payoutFrequency: 'WEEKLY' },
      { payoutFrequency: null },
    ]);
    expect(tabs.map((t) => [t.value, t.count])).toEqual([
      ['WEEKLY', 1],
      ['MONTHLY', 2],
    ]);
    expect(defaultFrequency(tabs)).toBe('MONTHLY');
    expect(defaultFrequency(frequencyTabs([{ payoutFrequency: 'WEEKLY' }, { payoutFrequency: 'BIWEEKLY' }]))).toBe('WEEKLY');
    expect(defaultFrequency([])).toBe('MONTHLY');
  });

  it('chip: a repassar, repassado, sem recebimento', () => {
    expect(periodChip('PENDING')).toEqual({ tone: 'amber', label: 'A repassar' });
    expect(periodChip('PAID')).toEqual({ tone: 'green', label: 'Repassado' });
    expect(periodChip('NOT_RECEIVED')).toEqual({ tone: 'neutral', label: 'Sem recebimento' });
  });

  it('vencimento por extenso', () => {
    expect(dueEvery('WEEKLY', '2026-12-07')).toBe('toda segunda');
    expect(dueEvery('WEEKLY', '2026-12-12')).toBe('todo sábado');
    expect(dueEvery('BIWEEKLY', '2026-12-09')).toBe('toda quarta, a cada 14 dias');
    expect(dueEvery('MONTHLY', '2026-12-08')).toBe('todo dia 8');
  });
});

describe('payout-periods: conta do extrato', () => {
  const base: PeriodStatement = {
    ownerId: 'o1',
    ownerName: 'José Antônio',
    administratorName: 'Karina Frotas',
    documentMasked: null,
    pixKeyMasked: null,
    period: { key: '2026-12-07', frequency: 'WEEKLY', start: '2026-12-07', end: '2026-12-13' },
    status: 'PENDING',
    feeType: 'PERCENT',
    feeValue: 1000,
    rentCents: 65000,
    feeCents: 6500,
    reimbursementsCents: 4280,
    deductionsCents: 0,
    totalCents: 62780,
    paidOn: null,
    paidAmountCents: null,
    hasReceipt: false,
    markedAt: null,
    markedByName: null,
    cars: [],
  };

  it('aluguel − taxa + reembolsos − descontos = total', () => {
    expect(statementMath(base)).toBe(base.totalCents);
    const lines = statementSummary(base);
    expect(lines.map((l) => [l.key, l.sign, l.cents])).toEqual([
      ['rent', '', 65000],
      ['fee', '−', 6500],
      ['reimbursements', '+', 4280],
    ]);
    expect(lines.find((l) => l.key === 'fee')?.hint).toBe('10%');
  });

  it('descontos entram só quando existem', () => {
    const lines = statementSummary({ ...base, deductionsCents: 12000, totalCents: 50780 });
    expect(lines.at(-1)).toMatchObject({ key: 'deductions', sign: '−', cents: 12000 });
  });

  it('aluguel do contrato como na prestação de contas', () => {
    const weekly = rentalTerms({ billingFrequency: 'WEEKLY', periodRateCents: 65000, dueWeekday: 'MONDAY' });
    expect(weekly.replace(/\s/g, ' ')).toBe('R$ 650,00 por semana (vencimento às segundas)');
    const monthly = rentalTerms({ billingFrequency: 'MONTHLY', periodRateCents: 250000, dueWeekday: null });
    expect(monthly.replace(/\s/g, ' ')).toBe('R$ 2.500,00 por mês');
  });

  it('período passado, sem marca e vazio: itens foram para um repasse posterior', () => {
    const car = {
      vehicleId: 'v1', plate: 'ABC1D23', brand: null, model: null, status: 'NOT_RECEIVED',
      rentCents: 0, feeType: null, feeValue: null, feeCents: 0, netRentCents: 0,
      rentLines: [], rentals: [], reimbursements: [], reimbursementsCents: 0, carriedReimbursements: [],
      expenses: [], expensesCents: 0, carriedExpenses: [], fines: [], ownerFinesCents: 0, carriedFines: [],
      carriedNetCents: 0, deductionsCents: 0, totalCents: 0, nextDueDate: null,
    } as PeriodStatement['cars'][number];
    const empty = { ...base, status: 'NOT_RECEIVED' as const, totalCents: 0, cars: [car] };
    expect(settledLater(empty, '2026-12-16')).toBe(true);
    expect(settledLater(empty, '2026-12-13')).toBe(false);
    expect(settledLater({ ...empty, status: 'PAID' }, '2026-12-16')).toBe(false);
    const withRent = {
      ...empty,
      cars: [{ ...car, rentLines: [{ rentalId: 'r', dueDate: '2026-12-07', paidDate: null, cents: 1, rentalStartDate: null, weekNumber: 1, carried: false }] }],
    };
    expect(settledLater(withRent, '2026-12-16')).toBe(false);
  });

  it('nome do PDF sem acento nem espaço', () => {
    expect(statementFileName(base)).toBe('Prestacao_Contas_Jose_Antonio_07-12_a_13-12');
  });
});
