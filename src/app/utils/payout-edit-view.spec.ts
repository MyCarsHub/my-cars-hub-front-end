import { describe, expect, it } from 'vitest';

import { formatBRL } from '../types/dashboard.types';
import { PayoutChange } from '../types/owner-payout-edit.types';
import {
  changeView,
  changeWhen,
  datesChangedLine,
  feeLess,
  leftOutReason,
  payoutTitle,
  sinceLabel,
  suggestionLabel,
} from './payout-edit-view';

const TODAY = '2026-12-22';
const DATES: PayoutChange = {
  kind: 'DATES', at: '2026-12-22T10:18:00-03:00', byName: 'Marina Exemplo', byRole: 'OWNER',
  periodStart: '2026-12-07', periodEnd: '2026-12-20', vehicleId: null, plate: null,
  fields: [
    { name: 'end', from: '2026-12-13', to: '2026-12-20' },
    { name: 'start', from: '2026-12-07', to: '2026-12-07' },
  ],
};
const change = (extra: Partial<PayoutChange>): PayoutChange => ({ ...DATES, fields: [], ...extra });

describe('payout-edit-view', () => {
  it('datas escolhidas não viram "Semana de"', () => {
    const p = { key: '2026-12-07', frequency: 'WEEKLY' as const, start: '2026-12-07', end: '2026-12-20' };
    expect(payoutTitle(p)).toBe('07/12 a 20/12');
    expect(payoutTitle({ ...p, end: '2026-12-13' })).toBe('Semana de 07/12 a 13/12');
    expect(suggestionLabel('MONTHLY')).toBe('Sugestão do mês');
    expect(suggestionLabel('BIWEEKLY')).toBe('Sugestão da quinzena');
  });

  it('taxa e "conta desde"', () => {
    expect(feeLess('PERCENT', 1000, 19500)).toBe('menos 10% de taxa');
    expect(feeLess('FIXED_PER_CAR_PER_MONTH', 5000, 10000)).toBe(`menos ${formatBRL(10000)} de taxa`);
    expect(feeLess(null, null, 0)).toBe('sem taxa');
    // Taxa zerada só porque nada foi recebido não é "sem taxa".
    expect(feeLess('PERCENT', 1000, 0)).toBe('menos 10% de taxa');
    expect(feeLess('FIXED_PER_CAR_PER_MONTH', 5000, 0)).toBe('');
    expect(sinceLabel(null)).toBe('Conta desde o início');
    expect(sinceLabel('2026-12-22')).toBe('Conta desde 22/12/2026');
    expect(
      leftOutReason({ vehicleId: 'v', plate: 'TST1L21', model: null, since: '2026-12-22', payments: 1, totalCents: 1 }, 'Sérgio Exemplo'),
    ).toBe('O TST1L21 só conta para Sérgio desde 22/12/2026.');
  });

  it('quando: hoje, outro dia e outro ano, no fuso de São Paulo', () => {
    expect(changeWhen('2026-12-22T10:18:00-03:00', TODAY)).toBe('hoje às 10h18');
    expect(changeWhen('2026-12-22T01:30:00Z', TODAY)).toBe('21/12 às 22h30');
    expect(changeWhen('2025-12-21T09:05:00-03:00', TODAY)).toBe('21/12/2025 às 09h05');
  });

  it('quem mudou as datas, com as de antes', () => {
    expect(datesChangedLine([change({ kind: 'CAR_SINCE' }), DATES], TODAY)).toBe(
      'Marina Exemplo, Dono, mudou as datas hoje às 10h18. Antes: 07/12 a 13/12.',
    );
    expect(datesChangedLine([{ ...DATES, byName: null, byRole: null }], TODAY)).toBe(
      'Alguém da equipe mudou as datas hoje às 10h18. Antes: 07/12 a 13/12.',
    );
    expect(datesChangedLine([], TODAY)).toBeNull();
  });

  it('a trilha diz quem, quando e de quanto para quanto', () => {
    expect(changeView(DATES, TODAY)).toEqual({
      title: 'Marina Exemplo mudou as datas',
      who: 'Dono, hoje às 10h18',
      lines: ['De 07/12 a 13/12 para 07/12 a 20/12'],
    });
    expect(
      changeView(change({ kind: 'EDITED', byRole: 'MANAGER', fields: [
        { name: 'amountCents', from: '157500', to: '175500' },
        { name: 'paidOn', from: '2026-12-21', to: '2026-12-22' },
      ] }), TODAY),
    ).toEqual({
      title: 'Marina Exemplo editou o repasse',
      who: 'Gerenciador, hoje às 10h18',
      lines: [`Valor: de ${formatBRL(157500)} para ${formatBRL(175500)}`, 'Dia do Pix: de 21/12 para 22/12'],
    });
    expect(
      changeView(change({ kind: 'MARKED', fields: [
        { name: 'paidOn', from: null, to: '2026-12-21' },
        { name: 'amountCents', from: null, to: '157500' },
      ] }), TODAY).lines,
    ).toEqual([`Pix em 21/12, ${formatBRL(157500)}`]);
    const since = changeView(change({ kind: 'CAR_SINCE', plate: 'TST1L21', fields: [{ name: 'since', from: '2026-12-22', to: null }] }), TODAY);
    expect(since.title).toBe('Marina Exemplo mudou desde quando o TST1L21 conta');
    expect(since.lines).toEqual(['Antes desde 22/12/2026, agora desde o início']);
    expect(changeView(change({ kind: 'RECEIPT', fields: [{ name: 'receipt', from: 'a.pdf', to: 'b.pdf' }] }), TODAY)).toMatchObject({
      title: 'Marina Exemplo trocou o comprovante', lines: ['b.pdf'],
    });
    expect(changeView(change({ kind: 'UNMARKED' }), TODAY).title).toBe('Marina Exemplo desfez o repasse');
  });
});
