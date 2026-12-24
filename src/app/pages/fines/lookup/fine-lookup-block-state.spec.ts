import { describe, expect, it } from 'vitest';

import type { FineLookupUnavailableReason } from '../../../types/fine-lookup-settings.types';
import { leadsThePage, lookupBlock, lookupEmpty } from './fine-lookup-block-state';
import { lookupRun, lookupSettings, lookupUsage } from './fine-lookup.testing';

const OFF = { frequency: 'NONE', effectiveFrequency: 'NONE' } as const;
const BLOCKED = { ...OFF, paidFrequenciesAvailable: false } as const;
const REASONS: FineLookupUnavailableReason[] = [
  'NO_SUBSCRIPTION', 'TRIAL', 'PARTNER', 'NOT_STRIPE', 'NOT_MONTHLY', 'PAST_DUE', 'CANCELED', 'CANCELING', 'NOT_LINKED',
];

describe('o que a página Multas mostra da busca automática', () => {
  it.each([
    ['lendo', undefined, true, 'loading', true],
    ['a leitura falhou', null, true, 'failed', false],
    ['desligada na plataforma, para o dono', lookupSettings({ ...OFF, lookupEnabled: false }), true, 'hidden', false],
    ['desligada na plataforma vence a frequência gravada', lookupSettings({ lookupEnabled: false }), true, 'hidden', false],
    ['ligada', lookupSettings(), true, 'on', false],
    ['ligada, para o gerente', lookupSettings(), false, 'on', false],
    ['desligada, para o gerente', lookupSettings(OFF), false, 'manager', false],
    ['bloqueada, para o gerente', lookupSettings(BLOCKED), false, 'manager', false],
    ['parada pela cobrança', lookupSettings({ effectiveFrequency: 'NONE', paidFrequenciesAvailable: false }), true, 'stopped', false],
    ['nunca ligada e não pode', lookupSettings(BLOCKED), true, 'unavailable', false],
    ['pode ligar', lookupSettings(OFF), true, 'offer', true],
    ['gravada, sem valer, e já pode de novo', lookupSettings({ effectiveFrequency: 'NONE' }), true, 'offer', true],
    ['sem preço do servidor não há o que confirmar', lookupSettings({ ...OFF, unitPriceCents: undefined, priceCents: {} }), true, 'failed', false],
  ] as const)('%s', (_, settings, owner, kind, leads) => {
    const block = lookupBlock(settings, owner);
    expect(block.kind).toBe(kind);
    expect(leadsThePage(block)).toBe(leads);
  });

  it.each(REASONS)('%s: a frase e a saída, com e sem frequência gravada', (unavailableReason) => {
    const never = lookupBlock(lookupSettings({ ...BLOCKED, unavailableReason }), true);
    const stopped = lookupBlock(
      lookupSettings({ frequency: 'WEEKLY', effectiveFrequency: 'NONE', paidFrequenciesAvailable: false, unavailableReason }),
      true,
    );
    if (never.kind !== 'unavailable' || stopped.kind !== 'stopped') throw new Error('estado errado');
    expect(never.sentence).toMatch(/\.$/);
    expect(stopped.sentence).toMatch(/^A busca semanal parou porque /);
    expect(stopped.exit).toEqual(never.exit);
    const talk = unavailableReason === 'PARTNER' || unavailableReason === 'NOT_LINKED';
    expect(never.exit).toEqual(talk ? { label: 'Falar com a gente', link: '/suporte' } : expect.objectContaining({ link: '/billing' }));
    expect(never.sentence + stopped.sentence).not.toMatch(/·|grátis agora/);
  });

  it('atraso: a saída é o pagamento, e a busca volta sozinha', () => {
    const block = lookupBlock(
      lookupSettings({ frequency: 'WEEKLY', effectiveFrequency: 'NONE', paidFrequenciesAvailable: false, unavailableReason: 'PAST_DUE' }),
      true,
    );
    expect(block).toMatchObject({
      sentence: 'A busca semanal parou porque há um pagamento da assinatura em atraso. Ela volta sozinha depois do pagamento.',
      exit: { label: 'Ver pagamento' },
    });
  });
});

describe('a lista vazia diz o que se sabe', () => {
  it('ligada: a última e a próxima busca, sem prometer todas as multas', () => {
    const block = lookupBlock(lookupSettings({ frequency: 'WEEKLY', effectiveFrequency: 'WEEKLY', nextRunDate: '2026-12-28' }), true);
    expect(lookupEmpty(block, lookupUsage({ lastRun: lookupRun({ date: '2026-12-21' }) }))).toEqual({
      icon: 'alert',
      title: 'Nenhuma multa encontrada',
      text: 'Última busca em 21/12, próxima em 28/12. Multa em prazo de defesa e algumas de prefeitura podem não aparecer.',
    });
    expect(lookupEmpty(block, lookupUsage({ lastRun: null }))?.text).toBe('A primeira busca é em 28/12.');
    // Sem o uso do mês não se sabe se já houve busca.
    expect(lookupEmpty(block, null)?.text).toBe(
      'Próxima busca em 28/12. Multa em prazo de defesa e algumas de prefeitura podem não aparecer.',
    );
  });

  it('sem o Buscador na plataforma a página não fala dele: volta a frase e o botão de sempre', () => {
    expect(lookupEmpty(lookupBlock(lookupSettings({ ...OFF, lookupEnabled: false }), true), null)).toBeNull();
  });

  it('desligada avisa que pode haver multa; sem saber da busca, não afirma nada dela', () => {
    expect(lookupEmpty(lookupBlock(lookupSettings(OFF), true), null)).toEqual({
      icon: 'alert',
      title: 'Nenhuma multa cadastrada',
      text: 'Nenhuma busca automática está ligada. Pode existir multa que ainda não aparece aqui.',
    });
    for (const unknown of [undefined, null]) {
      expect(lookupEmpty(lookupBlock(unknown, true), null)?.text).toBe('Pode existir multa que ainda não aparece aqui.');
    }
  });
});
