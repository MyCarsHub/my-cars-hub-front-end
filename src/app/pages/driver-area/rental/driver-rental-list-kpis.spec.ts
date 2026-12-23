import { describe, expect, it } from 'vitest';
import type { DriverCharge } from '../../../types/driver-charges.types';
import type { RentalListItemDto } from '../../../types/rental.types';
import { driverRentalKpis } from './driver-rental-list-kpis';

const TODAY = '2026-12-23';
const RENTALS = [{ id: 'r1', status: 'ACTIVE' }] as RentalListItemDto[];

const charge = (over: Partial<DriverCharge>): DriverCharge => ({
  id: 'c1',
  kind: 'RENTAL_PERIOD',
  amount: 65000,
  status: 'PENDING',
  dueDate: '2026-12-28',
  periodIndex: 1,
  paidAt: null,
  checkoutUrl: 'https://pay.example/i/1',
  ...over,
});
const caucao = (over: Partial<DriverCharge> = {}) =>
  charge({ id: 'cau', kind: 'CAUCAO', amount: 100000, periodIndex: null, ...over });

describe('driverRentalKpis', () => {
  const kpi = (key: string, charges: DriverCharge[] | null) => {
    const tile = driverRentalKpis(RENTALS, new Map([['r1', charges]]), TODAY).find(
      (k) => k.key === key,
    )!;
    return { value: tile.value, detail: tile.detail?.replace(/\s/g, ' ') ?? null };
  };

  it('a próxima é a do aluguel, mesmo com a caução aberta antes', () => {
    expect(kpi('next', [caucao({ dueDate: '2026-12-24' }), charge({})])).toEqual({
      value: 65000,
      detail: 'Em 28/12, em 5 dias',
    });
  });

  it('só a caução em aberto: mostra a caução, nunca "Nenhuma em aberto"', () => {
    expect(kpi('next', [caucao()])).toEqual({ value: 100000, detail: 'Caução, vence em 28/12' });
    expect(kpi('next', [caucao({ dueDate: null })])).toEqual({
      value: 100000,
      detail: 'Caução, sem data de vencimento',
    });
  });

  it('nada a vencer: diz isso, e não que não há nada em aberto quando há atraso', () => {
    const late = charge({ dueDate: '2026-12-21', status: 'PAST_DUE' });
    expect(kpi('next', [])).toEqual({ value: null, detail: 'Nenhuma em aberto' });
    expect(kpi('next', [late])).toEqual({ value: null, detail: 'Nenhuma a vencer' });
    expect(kpi('overdue', [late])).toEqual({ value: 1, detail: 'R$ 650,00, venceu em 21/12' });
  });

  it('a próxima leva o dia dela no quadradinho; sem data ou sem próxima, o ícone', () => {
    const next = (list: DriverCharge[]) => driverRentalKpis(RENTALS, new Map([['r1', list]]), TODAY)[0];
    expect(next([charge({})]).date).toBe('2026-12-28');
    expect(next([caucao({ dueDate: null })]).date).toBeNull();
    expect(next([]).date).toBeNull();
  });

  it('devolvida não conta como paga', () => {
    const paid = charge({ id: 'p', status: 'PAID', paidAt: '2026-12-20T10:00:00' });
    expect(kpi('paid', [paid, caucao({ status: 'REFUNDED' })]).value).toBe(1);
  });

  it('sem a leitura de um aluguel, nenhum número é inventado', () => {
    for (const key of ['next', 'paid', 'overdue']) expect(kpi(key, null).value).toBeNull();
    expect(kpi('next', null).detail).toBeNull();
  });
});
