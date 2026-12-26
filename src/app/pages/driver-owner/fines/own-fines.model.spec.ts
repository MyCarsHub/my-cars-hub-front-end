import { describe, expect, it } from 'vitest';

import { PAID_FINE, driverFine } from './own-fines.testing';
import { dueText, fineKpis, matchesFine, momentText, orderFines, severityText, statusOf } from './own-fines.model';

const TODAY = '2026-12-21';

describe('numbers of his fines', () => {
  it('open, paid in the year, with the 20% off and the points', () => {
    const [open, paid, discount, points] = fineKpis([driverFine(), PAID_FINE], TODAY);
    expect(open).toMatchObject({ value: 13016, detail: '1 multa' });
    expect(paid).toMatchObject({ value: 19523, detail: '1 multa' });
    expect(discount).toMatchObject({ value: 10413, detail: 'Até 12/01', date: '2027-01-12' });
    expect(points).toMatchObject({ value: 9, detail: 'Destas 2 multas' });
  });

  it('past the due date there is no discount, and last year is not this year', () => {
    const late = driverFine({ dueDate: '2026-12-01' });
    const old = { ...PAID_FINE, paidDate: '2025-09-01' };
    const [, paid, discount] = fineKpis([late, old], TODAY);
    expect(discount).toMatchObject({ value: 0, date: null, detail: 'Nenhuma no prazo' });
    expect(paid.value).toBe(0);
    expect(statusOf(late, TODAY)).toEqual({ label: 'Vencida', tone: 'red' });
    expect(dueText(late, TODAY)).toBe('Venceu 01/12');
  });

  it('a cancelled fine gives no points and is not open', () => {
    const [open, , , points] = fineKpis([driverFine({ status: 'CANCELED' })], TODAY);
    expect(open.value).toBe(0);
    expect(points.value).toBe(0);
  });

  it('tells severity, hour and payment without inventing', () => {
    expect(severityText(driverFine())).toBe('Média, 4 pontos');
    expect(severityText({ severity: null, points: null })).toBe('');
    expect(momentText('2026-12-03T00:00:00')).toBe('03/12/2026');
    expect(momentText('2026-12-03T08:15:00')).toBe('03/12/2026, 08:15');
    expect(dueText(PAID_FINE, TODAY)).toBe('Paga em 01/09');
  });

  it('finds by words without accent and by day', () => {
    expect(matchesFine(driverFine(), 'ate 20')).toBe(true);
    expect(matchesFine(driverFine(), '03/12/2026')).toBe(true);
    expect(matchesFine(PAID_FINE, 'detran')).toBe(true);
    expect(matchesFine(PAID_FINE, 'velocidade')).toBe(false);
  });

  it('orders by the nearest due date with the paid ones at the end', () => {
    const later = driverFine({ id: 'f-3', dueDate: '2027-03-01' });
    expect(orderFines([PAID_FINE, later, driverFine()], 'DUE').map((f) => f.id)).toEqual([
      'f-1',
      'f-3',
      'f-2',
    ]);
  });
});
