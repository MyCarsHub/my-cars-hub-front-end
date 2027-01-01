import { describe, expect, it } from 'vitest';

import { chargeDue, chargesDue, dueGroup } from '../services/charges-due.testing';
import { daysUntil, dueCountText, dueNote, lateOnly, rentalsIn } from './charges-due';

const TODAY = '2026-12-31';

describe('charges due: the words and the counts', () => {
  it.each([
    ['2026-12-31', 'Vence hoje'],
    ['2027-01-01', 'Vence amanhã'],
    ['2027-01-02', 'Vence em 2 dias'],
    ['2026-12-30', 'Venceu há 1 dia'],
    ['2026-12-28', 'Venceu há 3 dias'],
    [null, 'Em atraso'],
  ])('due on %s: %s', (dueDate, words) => {
    expect(dueNote(chargeDue({ dueDate }), TODAY)).toBe(words);
  });

  it('a charge that was not generated is never late', () => {
    for (const dueDate of ['2026-12-01', '2027-01-05', null]) {
      expect(dueNote(chargeDue({ status: 'FAILED', dueDate }), TODAY)).toBe('Não foi gerada');
    }
  });

  it('counts days over the end of the summer time and of the year', () => {
    expect(daysUntil('2027-01-07', TODAY)).toBe(7);
    expect(daysUntil('2026-03-01', '2026-02-28')).toBe(1);
  });

  it('two charges of one rental are one rental', () => {
    const due = chargesDue({
      overdue: dueGroup(chargeDue(), chargeDue({ chargeId: 'c2' }), chargeDue({ rentalId: 'r2' })),
    });
    expect(rentalsIn(due.overdue)).toBe(2);
    expect(dueCountText(due.overdue)).toBe('2 aluguéis');
    expect(dueCountText(dueGroup(chargeDue()))).toBe('1 aluguel');
    expect(dueCountText(dueGroup())).toBe('Nenhum aluguel');
  });

  it('with charges left unread it counts charges, and says so', () => {
    expect(dueCountText({ count: 1200, amountCents: 1, items: [chargeDue()] })).toBe(
      '1200 cobranças',
    );
  });

  it('what was not generated is counted apart only until its day', () => {
    const failed = (chargeId: string, dueDate: string | null) =>
      chargeDue({ chargeId, rentalId: chargeId, status: 'FAILED', dueDate });
    const overdue = dueGroup(
      chargeDue(),
      failed('a', '2027-01-02'),
      failed('b', '2026-12-30'),
      failed('c', null),
    );
    const late = lateOnly(chargesDue({ overdue }));
    expect(late.notGenerated).toBe(1);
    expect(late.group.count).toBe(3);
    // The amount closes with the panel, the tab and the e-mail: nothing leaves it.
    expect(late.group.amountCents).toBe(overdue.amountCents);
    expect(dueCountText(late.group, late.notGenerated)).toBe('3 aluguéis, 1 cobrança não foi gerada');
    expect(dueCountText(dueGroup(), 2)).toBe('2 cobranças não foram geradas');
  });
});
