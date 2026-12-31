import { describe, expect, it } from 'vitest';
import type { OwnCar } from '../../types/own-car.types';
import { carTiles } from '../driver-owner/car/own-car-page.model';
import { heroModel, periodModel } from './driver-dashboard.model';
import { toDashboard } from './driver-finance.source';
import type { DriverDashboardData } from './driver-finance.types';
import { homeHero, homeSplit, homeSplitText, homeTiles } from './home/driver-home.model';
import { costKpis, costSplit } from './money/money.model';

const MONDAY = '2026-10-05';
const TODAY = '2026-10-08';
const SUNDAY = '2026-10-11';
const NOTICE = /sem contar o custo do carro/i;
const CAR = { ipvaAmount: null } as OwnCar;

const flat = (text: string | null | undefined) => (text ?? '').replace(/\u2060/g, '').replace(/\s+/g, ' ');

/** R$ 1.000 earned and R$ 300 spent from Monday to today, 200 km. What production sends today. */
const old = {
  today: { date: TODAY, incomeCents: 21000, expenseCents: 9600, rentAccruedCents: 0, profitCents: 11400 },
  totals: { incomeCents: 100000, expenseCents: 30000, netCents: 70000, entryCount: 5 },
  breakdown: { incomeCents: 100000, expenseCents: 30000, rentAccruedCents: 0, leftCents: 70000 },
  efficiency: { rides: 40, hours: 20, km: 200, profitPerKmCents: 350 },
  previousEfficiency: { rides: 40, hours: 20, km: 100, profitPerKmCents: 1000 },
  breakEven: { costsCents: 9600, rentCents: 0, carCents: 4000, earnedCents: 21000 },
};

/** The same week from the server that takes the car: 4 days of R$ 40. */
const withCar = {
  ...old,
  today: { ...old.today, carCents: 4000, profitAfterCarCents: 7400 },
  breakdown: { ...old.breakdown, carCents: 16000, leftAfterCarCents: 54000 },
  efficiency: { ...old.efficiency, profitPerKmAfterCarCents: 270 },
  previousEfficiency: { ...old.previousEfficiency, profitPerKmAfterCarCents: 180 },
};

const week = (answer: object) => toDashboard(answer, MONDAY, SUNDAY);
const costLeft = (d: DriverDashboardData) =>
  costKpis(d, 'monthCurrent', [], TODAY, 'Em outubro').find((k) => k.key === 'left')!;
const perKm = (d: DriverDashboardData) => homeTiles(d).find((t) => t.label === 'Lucro/km')!;
const carLeft = (d: DriverDashboardData) => carTiles(CAR, d, TODAY).find((t) => t.label === 'Sobrou')!;

/** Everything the screens say about the period, to look for the notice in. */
const words = (d: DriverDashboardData) =>
  [
    homeSplitText(d),
    perKm(d).hint,
    costLeft(d).detail,
    costSplit(d)?.note,
    periodModel(d).split.note,
    periodModel(d).tiles[3].hint,
    carLeft(d).hint,
  ].map(flat);

describe('the cost of the own car in the profit of a period', () => {
  it('R$ 1.000 earned, R$ 300 spent and 4 days of R$ 40 leave R$ 540, on every screen', () => {
    const d = week(withCar);
    expect(homeSplit(d).map((s) => [s.label, s.value])).toEqual([
      ['Sobrou para você', 54000],
      ['Carro', 16000],
      ['Despesas', 30000],
    ]);
    expect(costSplit(d)!.slices.map((s) => [s.label, s.value])).toEqual([
      ['Sobrou para você', 54000],
      ['Carro', 16000],
      ['Custos para rodar', 30000],
    ]);
    expect(costLeft(d)).toMatchObject({ value: 54000, detail: 'Já sem os custos e o carro' });
    expect(periodModel(d).split.rows.map((r) => [r.key, flat(r.value)])).toEqual([
      ['net', 'R$ 540,00'],
      ['exp', 'R$ 300,00'],
      ['car', 'R$ 160,00'],
    ]);
    expect(carLeft(d).value).toBe(54000);
    expect(flat(carLeft(d).hint)).toBe('De R$ 1.000,00, já sem o carro');
    expect(perKm(d)).toMatchObject({ value: 270, hint: 'Depois de despesas e do carro' });
    expect(flat(periodModel(d).tiles[3].value)).toBe('R$ 2,70');
    for (const text of words(d)) expect(text).not.toMatch(NOTICE);
  });

  it('the day is read as sent, and a period of one day says the same number', () => {
    const d = toDashboard(
      { ...withCar, breakdown: { ...old.breakdown, leftCents: 11400, carCents: 4000, leftAfterCarCents: 7400 } },
      TODAY,
      TODAY,
    );
    expect(d.today).toMatchObject({ carCents: 4000, profitCents: 7400 });
    expect(d.breakdown.leftCents).toBe(d.today.profitCents);
    expect(flat(homeHero(d.today, null).profit)).toBe('Sobraram R$ 74,00.');
    expect(flat(heroModel(d.today, null).net)).toBe('R$ 74,00');
  });

  it('a result that the car takes below zero is a loss, with no part "left"', () => {
    const d = week({
      ...withCar,
      breakdown: { incomeCents: 40000, expenseCents: 30000, rentAccruedCents: 0, leftCents: 10000, carCents: 16000, leftAfterCarCents: -6000 },
      efficiency: { ...old.efficiency, profitPerKmCents: 50, profitPerKmAfterCarCents: -30 },
    });
    expect(homeSplit(d).map((s) => s.label)).toEqual(['Carro', 'Despesas']);
    expect(flat(homeSplitText(d))).toBe('De R$ 400,00 ganhos no período. Saiu mais do que entrou: -R$ 60,00.');
    expect(costLeft(d)).toMatchObject({ label: 'Resultado no mês', value: -6000, detail: 'Saiu mais do que entrou' });
    expect(periodModel(d).split.positive).toBe(false);
    expect(carLeft(d).value).toBe(-6000);
    expect(perKm(d).value).toBe(-30);
  });

  /** The car of the period, its profit per km, and the one before without and with the car. */
  const compared = (car: number, now: number, before: number, beforeAfterCar: number) =>
    week({
      ...withCar,
      breakdown: { ...old.breakdown, carCents: car, leftAfterCarCents: 70000 - car },
      efficiency: { ...old.efficiency, profitPerKmAfterCarCents: now },
      previousEfficiency: { ...old.previousEfficiency, profitPerKmCents: before, profitPerKmAfterCarCents: beforeAfterCar },
    });
  const noPercentage = (d: DriverDashboardData) => {
    expect(perKm(d).delta).toBeNull();
    expect(periodModel(d).tiles[3].delta).toEqual({ text: 'sem comparação', good: null });
  };

  it('the car added after the period before: the same work is not "23% abaixo"', () => {
    noPercentage(compared(16000, 270, 350, 350));
  });

  it('the car in both: the answer does not say on how many days before, so there is no percentage', () => {
    noPercentage(compared(16000, 270, 350, 180));
  });

  it('the car only in the period before is not compared either', () => {
    noPercentage(compared(0, 350, 350, 270));
  });

  it('without a car in either period the percentage stays', () => {
    const d = compared(0, 350, 280, 280);
    expect(perKm(d).delta).toEqual({ text: '25% acima', tone: 'good' });
    expect(periodModel(d).tiles[3].delta).toEqual({ text: '▲ 25% vs anterior', good: true });
  });

  it('after a loss there is no percentage, for who rents and on both servers', () => {
    noPercentage(compared(0, 350, -30, -30));
    noPercentage(compared(0, -60, -30, -30));
    noPercentage(week({ ...old, previousEfficiency: { ...old.previousEfficiency, profitPerKmCents: -30 } }));
  });

  it('without km the profit per km is a dash, never the one without the car', () => {
    const d = week({ ...withCar, efficiency: { ...old.efficiency, km: 0, profitPerKmAfterCarCents: null } });
    expect(perKm(d).value).toBeNull();
  });

  it('a week before the car was registered has no car and no notice', () => {
    const d = week({ ...withCar, breakdown: { ...old.breakdown, carCents: 0, leftAfterCarCents: 70000 } });
    expect(costLeft(d).value).toBe(70000);
    expect(homeSplit(d).map((s) => s.label)).not.toContain('Carro');
    for (const text of words(d)) expect(text).not.toMatch(NOTICE);
  });

  it('the server of today: the week stays without the car and every screen says so', () => {
    const d = week(old);
    expect(d.breakdown).toMatchObject({ leftCents: 70000, carCents: 0, carLeftOut: true });
    expect(perKm(d).value).toBe(350);
    expect(perKm(d).delta).toEqual({ text: '65% abaixo', tone: 'bad' });
    expect(d.today).toMatchObject({ carCents: 4000, profitCents: 7400 });
    for (const text of words(d)) expect(text).toMatch(NOTICE);
  });

  it('half an answer is the server of today: the number without the car keeps the notice', () => {
    for (const half of [{ carCents: 16000 }, { leftAfterCarCents: 54000 }, { carCents: 16000, leftAfterCarCents: null }]) {
      const d = week({ ...withCar, breakdown: { ...old.breakdown, ...half } });
      expect(d.breakdown).toMatchObject({ leftCents: 70000, carLeftOut: true });
      expect(perKm(d).value).toBe(350);
    }
  });

  it('who rents sees the same with both servers', () => {
    const rent = { ...old.breakdown, rentAccruedCents: 40000, leftCents: 30000 };
    const before = week({ ...old, breakdown: rent, breakEven: { ...old.breakEven, carCents: 0 } });
    const after = week({
      ...old,
      today: { ...old.today, carCents: 0, profitAfterCarCents: 11400 },
      breakdown: { ...rent, carCents: 0, leftAfterCarCents: 30000 },
      efficiency: { ...old.efficiency, profitPerKmAfterCarCents: 350 },
      previousEfficiency: { ...old.previousEfficiency, profitPerKmAfterCarCents: 1000 },
      breakEven: { ...old.breakEven, carCents: 0 },
    });
    const screens = (d: DriverDashboardData) => [
      homeHero(d.today, null), heroModel(d.today, null), homeTiles(d), homeSplit(d), homeSplitText(d), costLeft(d), costSplit(d), periodModel(d),
    ];
    expect(screens(after)).toEqual(screens(before));
    expect(costLeft(after)).toMatchObject({ value: 30000, detail: 'Já sem o aluguel' });
    for (const text of words(after)) expect(text).not.toMatch(NOTICE);
  });
});
