import { describe, expect, it } from 'vitest';
import type { DriverCharge } from '../../../types/driver-charges.types';
import { chargeGroups, hasHiddenCharges, nextTerms, paidPeriods } from './driver-rental-next.model';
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
