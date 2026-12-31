import { describe, expect, it } from 'vitest';
import { simulateDashboard, simulateGoals } from '../driver-finance.simulator';
import { TODAY, expense, income } from '../driver-finance.testing';
import { homeHero, homeSplit, homeSplitText, homeTiles, licenseAlert } from './driver-home.model';

const GOALS = { dailyGoal: 30000, workDaysPerWeek: 6 };
const flat = (t: string) => t.replace(/\s+/g, ' ');

describe('home do motorista, visual novo', () => {
  it('meta: o que falta é a meta menos o que entrou, como em Metas', () => {
    const items = [income({ amount: 26060 }), expense({ amount: 12000 })];
    const dash = simulateDashboard(items, TODAY, TODAY, TODAY, null, GOALS);
    const hero = homeHero(dash.today, simulateGoals(items, GOALS, TODAY));
    expect(flat(hero.profit)).toBe('Sobraram R$ 140,60.');
    expect(hero.goal?.lead).toBe('Faltam');
    expect(flat(hero.goal?.strong ?? '')).toBe('R$ 39,40 para a meta');
  });

  it('"Do carro" só entra quando há custo do carro no dia', () => {
    const dash = simulateDashboard([income({ amount: 21000 })], TODAY, TODAY, TODAY, null, GOALS);
    const labels = (carCents?: number) =>
      homeHero({ ...dash.today, carCents }, null).parts.map((p) => p.label);
    expect(labels()).toEqual(['Ganhou', 'Gastou']);
    expect(labels(0)).toEqual(['Ganhou', 'Gastou']);
    expect(labels(4000)).toEqual(['Ganhou', 'Gastou', 'Do carro']);
  });

  it('o custo do carro tem a sua fatia hoje; num período maior o texto diz que ele não entrou', () => {
    const dash = simulateDashboard([income({ amount: 21000 }), expense({ amount: 9600 })], TODAY, TODAY, TODAY, null, GOALS);
    const own = (b: object) => ({ ...dash, breakdown: { ...dash.breakdown, ...b } });
    const today = own({ leftCents: 7400, carCents: 4000 });
    expect(homeSplit(today).map((s) => [s.label, s.value])).toEqual([
      ['Sobrou para você', 7400],
      ['Carro', 4000],
      ['Despesas', 9600],
    ]);
    expect(flat(homeSplitText(today))).toBe('De R$ 210,00 ganhos no período');
    expect(flat(homeSplitText(own({ carLeftOut: true })))).toBe(
      'De R$ 210,00 ganhos no período. Sem contar o custo do carro.',
    );
    const perKm = (d: typeof dash) => homeTiles(d).find((t) => t.label === 'Lucro/km')!;
    expect(perKm(today)).toMatchObject({ hint: 'Depois de despesas e do carro', delta: null });
    expect(perKm(own({ carLeftOut: true })).hint).toBe('Sem contar o custo do carro');
    expect(perKm(dash).hint).toBe('Depois de despesas e aluguel');
    expect(perKm(dash).delta).not.toBeNull();
  });

  it('nenhum valor dos dois cartões quebra depois do R$', () => {
    const items = [income({ amount: 21000 }), expense({ amount: 22886 })];
    const dash = simulateDashboard(items, TODAY, TODAY, TODAY, null, GOALS);
    const hero = homeHero(dash.today, simulateGoals(items, GOALS, TODAY));
    const texts = [hero.profit, hero.goalText, ...hero.parts.map((p) => p.value), ...hero.stats.map((s) => s.value)];
    for (const text of texts) expect(text).not.toMatch(/R\$ |-R\$/);
    expect(hero.profit).toBe('Hoje está em -\u2060R$\u00a018,86.');
  });

  it('meta batida não diz "Faltam R$ 0"; sem meta convida a definir', () => {
    const items = [income({ amount: 30000 })];
    const dash = simulateDashboard(items, TODAY, TODAY, TODAY, null, GOALS);
    expect(homeHero(dash.today, simulateGoals(items, GOALS, TODAY)).goal).toEqual({
      lead: '',
      strong: 'Meta do dia batida',
    });
    const none = homeHero(dash.today, null);
    expect(none.goal).toBeNull();
    expect(none.goalText).toBe('Você ainda não definiu uma meta.');
  });

  it('prejuízo no período: nenhuma fatia negativa na barra', () => {
    const dash = simulateDashboard(
      [income({ amount: 1000 }), expense({ amount: 5000 })],
      TODAY,
      TODAY,
      TODAY,
      null,
      null,
    );
    expect(dash.breakdown.leftCents).toBeLessThan(0);
    expect(homeSplit(dash).every((s) => s.value >= 0)).toBe(true);
  });

  it('CNH: avisa a 30 dias, no dia e vencida; antes disso, nada', () => {
    expect(licenseAlert(null, null)).toBeNull();
    expect(licenseAlert('2027-02-01', 31)).toBeNull();
    expect(licenseAlert('2027-01-20', 30)?.variant).toBe('warning');
    expect(licenseAlert(TODAY, 0)?.text).toBe('Sua CNH vence hoje.');
    expect(licenseAlert('2026-10-01', -3)?.variant).toBe('error');
  });
});
