import { describe, expect, it } from 'vitest';
import { lookupRun, lookupSettings, lookupUsage } from '../../fines/lookup/fine-lookup.testing';
import {
  carsCheckedLabel,
  finderChip,
  finderScheduleLine,
  finesFoundLabel,
  lastRunRow,
  lookupsLabel,
  spendFact,
} from './fines-finder.view';

/** Normaliza o espaço fino do Intl (R$ 1,00) para comparar texto. */
const plain = (s: string) => s.replace(/\s/g, ' ');

describe('fines-finder.view (FEAT-0678)', () => {
  it('linha do cartão: o plano e a próxima data do servidor (o "Ativa" fica no chip)', () => {
    const s = lookupSettings({ dayOfMonth: 2, nextRunDate: '2027-01-02' });
    expect(finderScheduleLine(s, null)).toBe('Busca mensal, todo dia 2 · próxima 02/01');
  });

  it('sem a data da configuração, usa a passada do job no uso', () => {
    const line = finderScheduleLine(lookupSettings(), lookupUsage({ nextPassAt: '2027-01-02' }));
    expect(line).toBe('Busca mensal · próxima 02/01');
  });

  it('sem frequência: chip "Sem busca automática" e nenhuma próxima, nem a do uso', () => {
    const s = lookupSettings({ frequency: 'NONE', effectiveFrequency: 'NONE' });
    expect(finderChip(s)).toBe('Sem busca automática');
    expect(finderScheduleLine(s, lookupUsage({ nextPassAt: '2026-12-19' }))).toBe('');
    expect(finderChip(lookupSettings())).toBe('Ativa');
  });

  it('plurais e mês por nome', () => {
    expect(finesFoundLabel(7, '2026-12')).toBe('multas em dezembro');
    expect(finesFoundLabel(1, '2026-12')).toBe('multa em dezembro');
    expect(lookupsLabel(29)).toBe('29 consultas');
    expect(lookupsLabel(1)).toBe('1 consulta');
    expect(carsCheckedLabel(1)).toBe('1 carro conferido');
  });

  it('gasto e limite só formatam os centavos do servidor', () => {
    const f = spendFact(lookupUsage({ manualSpentCents: 1450, manualCapCents: 5000 }));
    expect(plain(f.spent)).toBe('R$ 14,50');
    expect(plain(f.cap)).toBe('R$ 50,00');
  });

  it('última busca: cobrada com o valor; não cobrada diz isso', () => {
    const paid = lastRunRow(lookupRun({ billedCents: 536, finesCreated: 2, date: '2026-12-14' }));
    expect(paid.date).toBe('14/12');
    expect(paid.result).toBe('2 multas novas');
    expect(plain(paid.cost)).toBe('R$ 5,36');
    expect(paid.billed).toBe(true);
    expect(paid.found).toBe(true);
    const free = lastRunRow(lookupRun({ billedCents: null, outcome: 'FAILED' }));
    expect(free.cost).toBe('Não cobrada');
    expect(free.billed).toBe(false);
    expect(free.result).toBe('Sem resposta');
  });
});
