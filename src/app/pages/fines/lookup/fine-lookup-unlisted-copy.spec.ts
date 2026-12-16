import { describe, expect, it } from 'vitest';
import { lookupRun } from './fine-lookup.testing';
import { unlistedLines, unlistedView } from './fine-lookup-unlisted-copy';

describe('multa não listada', () => {
  it('uma linha por órgão, municipais viram prefeituras', () => {
    const lines = unlistedLines([
      { agency: 'DER', amountCents: 12000 },
      { agency: 'MUNICIPAIS', amountCents: 8050 },
    ]).map((l) => l.replace(/\s/g, ' '));
    expect(lines).toEqual([
      'Existem R$ 120,00 em multas do DER no Detran que ainda não vêm detalhadas.',
      'Existem R$ 80,50 em multas de prefeituras no Detran que ainda não vêm detalhadas.',
    ]);
  });

  it('valor zero não vira linha; sem nada, sem cartão', () => {
    expect(unlistedLines([{ agency: 'DER', amountCents: 0 }])).toEqual([]);
    expect(unlistedView(lookupRun())).toBeNull();
    expect(unlistedView(null)).toBeNull();
  });

  it('fonte que não respondeu vira nota discreta, sem nomear o provedor', () => {
    const v = unlistedView(lookupRun({ failedSources: ['ESTADUAL'] }));
    expect(v?.lines).toEqual([]);
    expect(v?.failedNote).toContain('A próxima busca tenta de novo');
    expect(JSON.stringify(v)).not.toMatch(/Direct|Serpro|RENAINF|ESTADUAL/i);
  });

  it('órgão desconhecido, nem o RENAINF aparece pelo nome', () => {
    const [line] = unlistedLines([{ agency: 'RENAINF', amountCents: 500 }]);
    expect(line).not.toMatch(/RENAINF/);
  });
});
