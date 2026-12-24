import { describe, expect, it } from 'vitest';
import { simulateDashboard } from '../driver-finance.simulator';
import { TODAY, expense, income } from '../driver-finance.testing';
import type { DriverRentalContext, GoalProgress } from '../driver-finance.types';
import { homeSplit } from '../home/driver-home.model';
import { costSplit, earningKpis, rentRow } from './money.model';

const plain = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');
const rental: DriverRentalContext = {
  rentalId: 'r1',
  vehicleLabel: 'VW Gol',
  plate: 'ABC1D23',
  periodAmount: 65000,
  periodDays: 7,
  startDate: null,
  nextCharge: { amount: 65000, dueDate: TODAY },
  charges: [],
};
const dash = (items = [income({ amount: 412000 }), expense({ amount: 88000 })], own = rental) =>
  simulateDashboard(items, '2026-10-01', '2026-10-31', TODAY, own, null);

describe('números de Ganhos e Custos', () => {
  it('a meta do dia no cartão Hoje: falta, batida, e nunca um valor negativo', () => {
    const goal = (incomeCents: number, reached: boolean): GoalProgress => ({
      from: TODAY,
      to: TODAY,
      incomeCents,
      goalCents: 25000,
      percent: Math.round(incomeCents / 250),
      reached,
    });
    const today = (p: GoalProgress) => {
      const d = dash();
      const goals = { goal: null, today: p, week: p, month: p, weekDays: [], lastWeeks: [] };
      const cards = earningKpis({ ...d, goals: { ...goals, goal: { dailyGoal: 25000, workDaysPerWeek: 6 } } }, 'monthCurrent', 1, 'Em outubro');
      return cards.find((k) => k.key === 'today')!;
    };
    expect(plain(today(goal(21000, false)).detail)).toContain('R$ 40,00');
    expect(today(goal(26000, true)).detail).toBe('Meta batida');
    expect(plain(today(goal(26000, false)).detail)).toContain('R$ 0,00');
    expect(JSON.stringify(today(goal(50000, true)).parts)).not.toContain('200');
  });

  it('sem nenhum ganho no período não há o que dividir', () => {
    expect(costSplit(dash([expense()]))).toBeNull();
    expect(costSplit(dash([]))).toBeNull();
  });

  it('a divisão dos custos tem as cores do desenho dela; a do Início fica como era', () => {
    const colours = (rows: readonly { color: string }[]) => rows.map((r) => r.color);
    expect(costSplit(dash())!.slices.map((s) => s.label)).toEqual([
      'Sobrou para você',
      'Aluguel',
      'Custos para rodar',
    ]);
    expect(colours(costSplit(dash())!.slices)).toEqual([
      'var(--color-success-500)',
      'var(--color-amber-500)',
      'var(--color-rose-500)',
    ]);
    expect(colours(homeSplit(dash()))).toEqual([
      'var(--color-success-500)',
      'var(--color-primary-500)',
      'var(--color-brand-blue)',
    ]);
  });

  it('a cobrança de ontem já venceu: "hoje" é só o dia dela', () => {
    expect(rentRow(rental, TODAY)!.text).toBe('Vence sábado, 10/10, hoje');
    expect(rentRow(rental, '2026-10-11')!.text).toBe('Venceu sábado, 10/10, ontem');
    expect(rentRow(rental, '2026-10-13')!.text).toBe('Venceu sábado, 10/10, há 3 dias');
  });
});
