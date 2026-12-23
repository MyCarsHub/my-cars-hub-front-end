import { describe, expect, it } from 'vitest';

import { RentalChargeDto } from '../../../../types/rental.types';
import {
  chargeBadge,
  chargeOrigin,
  chargeRow,
  chargeStrip,
  depositPlanRow,
  paidSummary,
  progressUnits,
  receivedOutsideRow,
  showAllLabel,
} from './rental-charge-rows';

const TODAY = '2026-12-21';

const charge = (over: Partial<RentalChargeDto> = {}): RentalChargeDto =>
  ({
    id: 'c-1',
    kind: 'RENTAL_PERIOD',
    periodIndex: 0,
    amount: 45_000,
    status: 'PENDING',
    dueDate: '2026-12-27',
    paidAt: null,
    externalId: null,
    ...over,
  }) as RentalChargeDto;

describe('chargeOrigin', () => {
  const paid = { status: 'PAID', paidAt: '2026-10-07T09:31:00', externalId: 'pay_1' } as const;

  it('says Asaas only for a paid charge that lives in the gateway', () => {
    expect(chargeOrigin(charge(paid))).toBe('asaas');
    expect(chargeOrigin(charge({ externalId: 'pay_1' }))).toBeNull();
  });

  it('says outside when flagged, settled by a person or never sent to the gateway', () => {
    expect(chargeOrigin(charge({ ...paid, receivedOutside: true }))).toBe('outside');
    expect(chargeOrigin(charge({ ...paid, settledBy: { userId: 'u-1', name: 'Ana' } }))).toBe(
      'outside',
    );
    expect(chargeOrigin(charge({ ...paid, externalId: null }))).toBe('outside');
  });
});

describe('chargeRow', () => {
  it('paid: the day and the hour of the payment', () => {
    const row = chargeRow(charge({ status: 'PAID', paidAt: '2026-10-07T09:31:00' }), TODAY);
    expect(row).toMatchObject({ mark: 'done', line: 'Paga em 07/10, 09:31', late: null });
    expect(row.chip).toMatchObject({ label: 'Paga', tone: 'green' });
  });

  it('paid at noon: nobody informed the hour, so only the day', () => {
    const row = chargeRow(charge({ status: 'PAID', paidAt: '2026-10-07T12:00:00' }), TODAY);
    expect(row.line).toBe('Paga em 07/10');
  });

  it('late: when it was due and for how many days', () => {
    const row = chargeRow(charge({ dueDate: '2026-12-06' }), TODAY);
    expect(row).toMatchObject({ mark: 'late', line: 'Venceu em 06/12', late: 'Há 15 dias' });
    expect(row.chip.tone).toBe('red');
  });

  it('due today is not late', () => {
    const row = chargeRow(charge({ dueDate: TODAY }), TODAY);
    expect(row).toMatchObject({ mark: 'todo', line: 'Vence em 21/12', late: null });
  });

  it('writes the year only when it is another one', () => {
    expect(chargeRow(charge({ dueDate: '2027-01-03' }), TODAY).line).toBe('Vence em 03/01/27');
    const paid = charge({ status: 'PAID', externalId: 'pay_1', paidAt: '2025-12-30T12:31:00Z' });
    expect(chargeRow(paid, TODAY).line).toContain('Paga em 30/12/25, ');
  });

  it('canceled says when it would be due', () => {
    const row = chargeRow(charge({ status: 'CANCELED', dueDate: '2026-12-06' }), TODAY);
    expect(row).toMatchObject({ line: 'Vencia em 06/12', late: null });
  });
});

describe('deposit without a charge', () => {
  it('agreed and not charged keeps the label of the page', () => {
    expect(depositPlanRow('Pendente', false)).toMatchObject({
      mark: 'todo',
      origin: null,
      chip: { label: 'Pendente' },
    });
  });

  it('received outside is paid, whatever its old charge says', () => {
    expect(depositPlanRow('Pendente', true)).toMatchObject({ mark: 'done', origin: 'outside' });
    const old = chargeRow(charge({ status: 'CANCELED' }), TODAY);
    expect(receivedOutsideRow(old)).toMatchObject({ line: 'Recebida', chip: { label: 'Paga' } });
  });
});

describe('chargeBadge', () => {
  it('numbers the periods and gives a letter to the rest', () => {
    expect(chargeBadge(charge({ periodIndex: 4 }), 0)).toBe('5');
    expect(chargeBadge(charge({ periodIndex: null }), 2)).toBe('3');
    expect(chargeBadge(charge({ kind: 'CAUCAO' }), 0)).toBe('C');
    expect(chargeBadge(charge({ kind: 'AGREEMENT' }), 0)).toBe('Ac');
    expect(chargeBadge(charge({ kind: 'OVERDUE_FEE' }), 0)).toBe('M');
    expect(chargeBadge(charge({ kind: 'ADJUSTMENT' }), 0)).toBe('A');
  });
});

describe('progress', () => {
  it('counts a period in instalments once and leaves agreements out', () => {
    const units = progressUnits([
      charge({ id: 'a', instalmentCount: 2 }),
      charge({ id: 'b', instalmentCount: 2 }),
      charge({ id: 'c', periodIndex: 1 }),
      charge({ id: 'd', kind: 'AGREEMENT' }),
    ]);
    expect(units.map((u) => u.map((c) => c.id))).toEqual([['a', 'b'], ['c']]);
  });

  it('draws one block per period, late when any part of it is late', () => {
    const units = [
      [charge({ status: 'PAID' })],
      [charge({ status: 'PAID' }), charge({ dueDate: '2026-12-06' })],
      [charge()],
    ];
    expect(chargeStrip(units, TODAY).map((p) => p.state)).toEqual(['done', 'late', 'todo']);
  });

  it('joins the runs when there are too many periods to draw', () => {
    const units = Array.from({ length: 60 }, (_, i) => [
      charge({ status: i < 45 ? 'PAID' : 'PENDING' }),
    ]);
    expect(chargeStrip(units, TODAY)).toEqual([
      { state: 'done', grow: 45 },
      { state: 'todo', grow: 15 },
    ]);
  });

  it('agrees with the word of the period', () => {
    expect(paidSummary(8, 14, 'WEEKLY')).toBe('8 de 14 semanas pagas');
    expect(paidSummary(1, 30, 'DAILY')).toBe('1 de 30 dias pagos');
    expect(showAllLabel(29, 'WEEKLY')).toBe('Ver todas as 29 semanas');
  });
});
