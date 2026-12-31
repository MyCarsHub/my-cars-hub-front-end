import { describe, expect, it } from 'vitest';
import type { DriverCharge } from '../../../types/driver-charges.types';
import { allChargesLabel, chargeGroups, hasHiddenCharges, heroLabel, nextTerms, paidPeriods } from './driver-rental-next.model';
import type { ChargeRow } from './driver-rental-view';

const charge = (over: Partial<DriverCharge>): DriverCharge =>
  ({
    kind: 'RENTAL_PERIOD',
    status: 'PENDING',
    periodIndex: 1,
    dueDate: '2026-12-28',
    paidAt: null,
    ...over,
  }) as DriverCharge;

const row = (over: Partial<DriverCharge>, overdue = false): ChargeRow => ({
  charge: charge(over),
  title: 'Semana 12 · Aluguel semanal',
  sub: 'Vence segunda, 28/12/2026',
  overdue,
  amount: 'R$ 650,00',
  chipLabel: '',
  chipClass: '',
  payable: true,
});

describe('driver-rental-next.model', () => {
  it('um período em parcelas só conta como pago quando nenhuma parte está aberta', () => {
    const paid = { status: 'PAID' } as const;
    const charges = [
      charge({ ...paid, periodIndex: 1 }),
      charge({ ...paid, periodIndex: 2 }),
      charge({ periodIndex: 2 }),
      charge({ status: 'CANCELED', periodIndex: 3 }),
      charge({ kind: 'CAUCAO', periodIndex: null }),
    ];
    expect(paidPeriods(charges, 'WEEKLY')).toEqual({ text: '1 de 2 semanas pagas', percent: 50 });
    expect(paidPeriods([], 'WEEKLY')).toBeNull();
  });

  it('renegociada não fica devendo para sempre: sai da conta', () => {
    const paid = charge({ status: 'PAID', periodIndex: 1 });
    const moved = charge({ status: 'RENEGOTIATED', periodIndex: 2 });
    expect(paidPeriods([paid, moved], 'WEEKLY')).toEqual({ text: '1 de 1 semana paga', percent: 100 });
    expect(paidPeriods([moved], 'WEEKLY')).toBeNull();
  });

  it('PEND-0156: a última semana de 1 dia ainda é "Semana 3 do aluguel" no destaque', () => {
    const hero = { tone: 'next', label: 'Próxima cobrança' } as Parameters<typeof heroLabel>[0];
    expect(heroLabel(hero, 'ACTIVE', 'Semana 3, 1 dia de 7 · Aluguel semanal')).toBe('Semana 3 do aluguel');
    expect(heroLabel(hero, 'ACTIVE', 'Mês 2, 6 dias de 30 · Aluguel mensal')).toBe('Mês 2 do aluguel');
  });

  it('paga é chamada de "Paga", como a semana', () => {
    const paid = { ...row({ status: 'PAID', paidAt: '2026-12-21T10:00:00' }), chipLabel: 'Pago' };
    const [group] = chargeGroups({ rows: [paid], openCount: 0, paidCount: 1 }, 'WEEKLY', false);
    expect(group.lines[0].chip).toBe('Paga');
  });

  it('"Ver as 14 semanas e a caução" só quando é isso mesmo que há', () => {
    const weeks = Array.from({ length: 14 }, (_, i) => row({ periodIndex: i }));
    const caucao = row({ kind: 'CAUCAO', periodIndex: null });
    const label = (rows: ChargeRow[], f: 'WEEKLY' | 'DAILY' | 'MONTHLY' | null = 'WEEKLY') =>
      allChargesLabel({ rows, openCount: rows.length, paidCount: 0 }, f);
    expect(label([...weeks, caucao])).toBe('Ver as 14 semanas e a caução');
    expect(label(weeks, 'MONTHLY')).toBe('Ver os 14 meses');
    expect(label(weeks, 'DAILY')).toBe('Ver os 14 dias');
    expect(label([...weeks, row({ kind: 'ADJUSTMENT' })])).toBe('Ver todas as 15 cobranças');
    expect(label([...weeks, row({ periodIndex: 13 })])).toBe('Ver todas as 15 cobranças');
    expect(label(weeks, null)).toBe('Ver todas as 14 cobranças');
  });

  it('o atraso nunca fica escondido, mesmo na lista curta', () => {
    const late = Array.from({ length: 5 }, () => row({}, true));
    const waiting = Array.from({ length: 4 }, () => row({}));
    const list = { rows: [...late, ...waiting], openCount: 9, paidCount: 0 };
    const groups = chargeGroups(list, 'WEEKLY', false);
    expect(groups.map((g) => [g.heading, g.lines.length])).toEqual([
      ['Atrasado', 5],
      ['Semanas', 3],
    ]);
    expect(hasHiddenCharges(list)).toBe(true);
    expect(groups[1].lines[0]).toMatchObject({ title: 'Semana 12', sub: 'Vence segunda, 28/12' });
  });

  it('o combinado usa as palavras do desenho e mantém R$', () => {
    const term = (label: string, value: string) => ({ label, value, wide: false });
    const terms = nextTerms([
      term('Valor semanal', 'R$ 650,00'),
      term('Caução', 'R$ 1.000,00 · Paga'),
      term('Início', '12/10/2026'),
    ]);
    expect(terms.map((t) => `${t.label}: ${t.value}`)).toEqual([
      'Valor da semana: R$ 650,00',
      'Caução: R$ 1.000,00, paga',
      'Início: 12/10/2026',
    ]);
  });
});
