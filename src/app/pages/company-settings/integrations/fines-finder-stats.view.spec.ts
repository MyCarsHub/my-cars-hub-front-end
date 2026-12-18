import { describe, expect, it } from 'vitest';

import type {
  FineLookupHistoryItem,
  FineLookupStats,
} from '../../../types/fine-lookup-stats.types';
import { historyRow, monthRows, periodNote, statsKpiDetails } from './fines-finder-stats.view';

const plain = (s: string) => s.replace(/\s/g, ' ');

function item(over: Partial<FineLookupHistoryItem> = {}): FineLookupHistoryItem {
  return {
    kind: 'ONE_OFF',
    day: '2026-12-08',
    finishedAt: null,
    runId: 'r-1',
    vehicleId: 'v-1',
    plate: 'BRA2E19',
    brand: 'Fiat',
    model: 'Mobi 1.0',
    lookups: 1,
    failed: 0,
    outcome: 'COMPLETED',
    finesFound: 0,
    billedCents: 290,
    ...over,
  };
}

const STATS: FineLookupStats = {
  period: 'QUARTER',
  from: '2026-10-01',
  lookups: { total: 1, scheduled: 0, oneOff: 1, billedCents: 290 },
  fines: { count: 1, amountCents: 19523, points: 7, vehicles: 1, open: 1 },
  months: [
    { month: '2026-12', lookups: 10, scheduled: 8, oneOff: 2, billedCents: 580, finesFound: 1 },
    { month: '2026-10', lookups: 5, scheduled: 5, oneOff: 0, billedCents: 0, finesFound: 0 },
  ],
};

/** FEAT-0676 — textos do Buscador de multas; o dinheiro só ganha formato. */
describe('fines-finder-stats.view', () => {
  it('detalhes dos números, no singular e no plural', () => {
    expect(statsKpiDetails(STATS)).toEqual({
      lookups: '0 automáticas · 1 avulsa',
      fines: 'em 1 carro',
      amount: '1 ainda em aberto',
    });
    expect(periodNote('ALL')).toBe('todo o histórico');
  });

  it('por mês: do mais antigo ao atual; barra pela contagem; gasto formatado do servidor', () => {
    const rows = monthRows(STATS);
    expect(rows.map((r) => r.label)).toEqual(['Out', 'Dez']);
    expect(rows.map((r) => r.bar)).toEqual([50, 100]);
    expect(plain(rows[1].spent)).toBe('R$ 5,80');
    expect(monthRows({ ...STATS, months: [] })).toEqual([]);
  });

  it('avulsa: placa, carro, data e custo cobrado', () => {
    const r = historyRow(item({ finesFound: 2 }), 0);
    expect(r).toMatchObject({
      key: 'r-1',
      date: '08/12',
      title: 'BRA2E19',
      subtitle: 'Fiat Mobi 1.0',
      type: 'Avulsa',
      result: { label: '2 multas', tone: 'amber' },
      billed: true,
    });
    expect(plain(r.cost)).toBe('R$ 2,90');
  });

  it('avulsa que falhou e não foi cobrada: "Falhou" em vermelho e "Não cobrada"', () => {
    const r = historyRow(item({ outcome: 'FAILED', failed: 1, billedCents: null }), 0);
    expect(r.result).toEqual({ label: 'Falhou', tone: 'red' });
    expect(r.cost).toBe('Não cobrada');
    expect(r.billed).toBe(false);
  });

  it('avulsa esperando resposta e sem multa', () => {
    expect(historyRow(item({ outcome: 'PENDING' }), 0).result.label).toBe('Esperando resposta');
    expect(historyRow(item({ outcome: 'NOT_FOUND' }), 0).result).toEqual({
      label: 'Nada encontrado',
      tone: 'neutral',
    });
  });

  it('passada automática agrupada: quantos carros, e "Falhou" só quando todas falharam', () => {
    const group = item({
      kind: 'SCHEDULED',
      runId: null,
      vehicleId: null,
      plate: null,
      brand: null,
      model: null,
      lookups: 23,
      outcome: null,
      billedCents: null,
    });
    const r = historyRow(group, 3);
    expect(r).toMatchObject({
      key: 'SCHEDULED-2026-12-08-3',
      title: 'Busca automática',
      subtitle: '23 carros · 23 consultas',
      type: 'Automática',
      cost: 'Não cobrada',
    });
    expect(historyRow({ ...group, failed: 23 }, 0).result.label).toBe('Falhou');
    // Back-end #777: billedCents passa a incluir as automáticas; o grupo mostra o valor como a avulsa.
    const billed = historyRow({ ...group, billedCents: 4_350 }, 0);
    expect(plain(billed.cost)).toBe('R$ 43,50');
    expect(billed.billed).toBe(true);
    expect(historyRow({ ...group, failed: 2 }, 0).result.label).toBe('Nada encontrado');
  });
});
