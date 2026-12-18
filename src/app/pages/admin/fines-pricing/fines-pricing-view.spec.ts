import { describe, expect, it } from 'vitest';

import {
  balanceCaption,
  dayMonth,
  historyRows,
  isChanged,
  requestFrom,
} from './fines-pricing-view';
import { balance, change, pricing } from './fines-pricing.testing';

describe('fines-pricing-view', () => {
  it('texto pt-BR vira centavos pelo parser do app; texto inválido não vira corpo', () => {
    const draft = {
      margin: '1.000,50',
      sources: [
        { code: 'RENAINF', text: '2,1' },
        { code: 'ESTADUAL', text: '1,90' },
        { code: 'RADAR', text: '0' },
      ],
    };
    expect(requestFrom(pricing(), draft)?.marginCents).toBe(100_050);
    expect(requestFrom(pricing(), draft)?.sources.map((s) => s.costCents)).toEqual([210, 190, 0]);
    expect(requestFrom(pricing(), { ...draft, margin: '1.00' })).toBeNull();
    expect(requestFrom(pricing(), { ...draft, sources: [] })).toBeNull();
  });

  it('sem diferença do que está em vigor não há mudança', () => {
    const same = {
      margin: '1,00',
      sources: [
        { code: 'RENAINF', text: '2,10' },
        { code: 'ESTADUAL', text: '1,90' },
        { code: 'RADAR', text: '0,36' },
      ],
    };
    expect(isChanged(pricing(), requestFrom(pricing(), same))).toBe(false);
    expect(isChanged(pricing(), requestFrom(pricing(), { ...same, margin: '1,01' }))).toBe(true);
  });

  it('histórico traduz campo e valor: fonte ligada/desligada, dinheiro em R$', () => {
    const rows = historyRows(
      [
        change({ field: 'RADAR.enabled', oldValue: 'true', newValue: 'false' }),
        change({
          id: 'h2',
          field: 'ESTADUAL.costCents',
          oldValue: null,
          newValue: '190',
          changedByName: null,
        }),
      ],
      pricing(),
    );
    expect(rows[0]).toMatchObject({ title: 'Radar (fonte)', change: 'ligada → desligada' });
    expect(rows[1]).toMatchObject({ title: 'Estadual', meta: '16/12, 14:02' });
    expect(rows[1].change.replace(/\s/g, ' ')).toBe('— → R$ 1,90');
  });

  it('data civil sem fuso e saldo sem gasto não promete duração', () => {
    expect(dayMonth('2027-01-01')).toBe('01/01');
    expect(balanceCaption(balance({ daysLeft: null, avgDailySpendCents: 0 }))).toBe(
      'Estimado pelo gasto das buscas.',
    );
    expect(balanceCaption(balance({ daysLeft: 1 }))).toContain('Dura cerca de 1 dia,');
  });
});
