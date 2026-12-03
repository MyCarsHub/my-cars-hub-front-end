import { describe, expect, it } from 'vitest';

import { addDaysIso, dueRange, monthBoundsIso } from './charge-list-filters';

const NONE = { from: '', to: '' };

describe('charge-list-filters (Vencimento)', () => {
  it('Hoje = de hoje até hoje', () => {
    expect(dueRange('TODAY', '2026-12-02', NONE)).toEqual({ dueFrom: '2026-12-02', dueTo: '2026-12-02' });
  });

  it('Próximos 7 dias = de hoje até hoje + 7, atravessando o mês e o ano', () => {
    expect(dueRange('NEXT_7_DAYS', '2026-12-28', NONE)).toEqual({ dueFrom: '2026-12-28', dueTo: '2027-01-04' });
  });

  it('Este mês = do dia 1 ao último dia do mês de hoje (fevereiro bissexto incluso)', () => {
    expect(dueRange('THIS_MONTH', '2026-12-02', NONE)).toEqual({ dueFrom: '2026-12-01', dueTo: '2026-12-31' });
    expect(monthBoundsIso('2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthBoundsIso('2027-02-10')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  });

  it('Escolher datas usa De / Até como vieram; vazio não filtra', () => {
    expect(dueRange('CUSTOM', '2026-12-02', { from: '2026-11-01', to: '' })).toEqual({
      dueFrom: '2026-11-01',
      dueTo: null,
    });
  });

  it('Qualquer data não manda intervalo', () => {
    expect(dueRange('', '2026-12-02', { from: '2026-11-01', to: '2026-11-30' })).toEqual({
      dueFrom: null,
      dueTo: null,
    });
  });

  it('addDaysIso conta no calendário', () => {
    expect(addDaysIso('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28');
  });
});
