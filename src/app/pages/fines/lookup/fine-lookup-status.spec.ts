import { describe, expect, it } from 'vitest';

import { fineLookupStatus } from './fine-lookup-status';
import { lookupSettings, lookupUsage } from './fine-lookup.testing';

/** Uma fonte só para o cartão de Multas e o Buscador (prod: "Ativa · Sem busca automática · Próxima: 19/12"). */
describe('fineLookupStatus', () => {
  it('sem frequência: "Sem busca automática" e nenhuma próxima, mesmo com a passada do job no uso', () => {
    const s = lookupSettings({ frequency: 'NONE', effectiveFrequency: 'NONE', nextRunDate: null });
    expect(fineLookupStatus(s, lookupUsage({ nextPassAt: '2026-12-19T06:00:00Z' }))).toEqual({
      on: false,
      label: 'Sem busca automática',
      next: null,
    });
  });

  it('com frequência: "Ativa" e a próxima da configuração antes da do uso', () => {
    const s = lookupSettings({ nextRunDate: '2027-01-02' });
    expect(fineLookupStatus(s, lookupUsage({ nextPassAt: '2026-12-19T06:00:00Z' }))).toEqual({
      on: true,
      label: 'Ativa',
      next: '02/01',
    });
  });
});
