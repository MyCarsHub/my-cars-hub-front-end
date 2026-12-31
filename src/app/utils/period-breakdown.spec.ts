import { describe, expect, it } from 'vitest';

import { BreakdownLike, breakdownChip, breakdownView, ownerSinceLine } from './period-breakdown';

const base: BreakdownLike = {
  start: '2026-12-01',
  end: '2026-12-07',
  status: 'PENDING',
  totalCents: 65000,
  paidOn: null,
  carriedCents: 0,
  ownCents: 65000,
  paidInStart: null,
  paidInEnd: null,
};

const TODAY = '2026-12-18';
const money = (s: string) => s.replace(/\s/g, ' ');

describe('breakdownChip', () => {
  it('pago traz o dia do Pix', () => {
    expect(breakdownChip({ ...base, status: 'PAID', paidOn: '2026-12-09' }, TODAY)).toEqual({
      tone: 'green',
      label: 'Pago em 09/12',
    });
  });

  it('período correndo é "A receber"; encerrado sem repasse é "Pendente"', () => {
    expect(breakdownChip({ ...base, end: '2026-12-21' }, TODAY).label).toBe('A receber');
    expect(breakdownChip({ ...base, end: TODAY }, TODAY).label).toBe('A receber');
    expect(breakdownChip(base, TODAY)).toEqual({ tone: 'amber', label: 'Pendente' });
  });

  it('nada recebido é "Sem aluguel"', () => {
    expect(breakdownChip({ ...base, status: 'NOT_RECEIVED' }, TODAY)).toEqual({
      tone: 'neutral',
      label: 'Sem aluguel',
    });
  });
});

describe('breakdownView', () => {
  it('mostra o total do back e o trazido de antes, sem somar nada', () => {
    const v = breakdownView({ ...base, totalCents: 77000, carriedCents: 12000, ownCents: 65000 }, TODAY);
    expect(money(v.amount)).toBe('R$ 770,00');
    expect(money(v.carried ?? '')).toBe('inclui R$ 120,00 de períodos anteriores');
    expect(v.paidIn).toBeNull();
    expect(v.range).toBe('01/12 a 07/12');
  });

  it('pago por um período posterior: o valor dele e com quem foi', () => {
    const v = breakdownView(
      {
        ...base,
        status: 'PAID',
        totalCents: 0,
        ownCents: 30000,
        carriedCents: 5000,
        paidInStart: '2026-12-08',
        paidInEnd: '2026-12-14',
      },
      TODAY,
    );
    expect(money(v.amount)).toBe('R$ 300,00');
    expect(v.paidIn).toBe('repassado junto com 08/12 a 14/12');
    expect(v.carried).toBeNull();
    expect(v.chip.label).toBe('Pago');
  });

  it('pago em parte: o que foi pago e o que falta, cada um como veio', () => {
    // O calculado (530) mais o que falta (90) não fecham com o pago (400): nada é somado na tela.
    const v = breakdownView({ ...base, status: 'PARTIAL', totalCents: 53000, paidAmountCents: 40000, differenceCents: 9000 }, TODAY);
    expect(money(v.amount)).toBe('R$ 400,00');
    expect(money(v.later ?? '')).toBe('falta R$ 90,00');
  });

  it('servidor sem o valor pago, ou período sem marca própria: como era', () => {
    const old = breakdownView({ ...base, status: 'PARTIAL', totalCents: 53000, differenceCents: 8000 }, TODAY);
    expect(money(old.amount)).toBe('R$ 530,00');
    expect(old.later).toBeNull();
    const open = breakdownView({ ...base, paidAmountCents: null, differenceCents: null }, TODAY);
    expect(money(open.amount)).toBe('R$ 650,00');
  });

  it('total negativo segue negativo', () => {
    const v = breakdownView({ ...base, totalCents: -5000, ownCents: -5000 }, TODAY);
    expect(v.negative).toBe(true);
    expect(money(v.amount)).toContain('-R$ 50,00');
  });
});

describe('ownerSinceLine', () => {
  const period = { start: '2026-12-01', end: '2026-12-07' };

  it('o carro mudou de dono dentro do período: a linha do corte', () => {
    expect(ownerSinceLine('2026-12-04', period)).toBe(
      'Pagamentos antes de 04/12 (quando o carro passou para este proprietário) não entram no repasse',
    );
    expect(ownerSinceLine('2026-12-07', period)).not.toBeNull();
  });

  it('sem corte, antes do início ou depois do fim: nada', () => {
    expect(ownerSinceLine(null, period)).toBeNull();
    expect(ownerSinceLine(undefined, period)).toBeNull();
    expect(ownerSinceLine('2026-12-01', period)).toBeNull();
    expect(ownerSinceLine('2026-11-20', period)).toBeNull();
    expect(ownerSinceLine('2026-12-08', period)).toBeNull();
  });
});
