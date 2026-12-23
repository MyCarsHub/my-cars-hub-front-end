import { describe, expect, it } from 'vitest';

import { fineProviderBase } from './fine-display';

describe('fineProviderBase', () => {
  it('a base conhecida tem nome de gente', () => {
    expect(fineProviderBase('DIRECTD')).toBe('sistema nacional');
  });

  it('um provedor sem rótulo nunca aparece pelo id: quem consulta não é nomeado na tela', () => {
    expect(fineProviderBase('NOVO_PROVEDOR')).toBe('');
    expect(fineProviderBase(null)).toBe('');
  });
});
