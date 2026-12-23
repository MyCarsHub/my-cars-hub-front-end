import { describe, expect, it } from 'vitest';
import { unbrokenMoney } from './unbroken-money';

describe('unbrokenMoney', () => {
  it('cola o R$ no número e o sinal no R$', () => {
    expect(unbrokenMoney('84% da meta de R$ 250')).toBe('84% da meta de R$\u00a0250');
    expect(unbrokenMoney('Hoje está em -R$ 18,86.')).toBe('Hoje está em -\u2060R$\u00a018,86.');
    expect(unbrokenMoney('- R$ 40,00')).toBe('-\u00a0R$\u00a040,00');
    expect(unbrokenMoney('+ R$ 210,00')).toBe('+\u00a0R$\u00a0210,00');
  });

  it('vale para cada valor da frase e deixa o resto igual', () => {
    expect(unbrokenMoney('R$ 1 de R$ 2')).toBe('R$\u00a01 de R$\u00a02');
    expect(unbrokenMoney('Sem o resultado de hoje.')).toBe('Sem o resultado de hoje.');
    expect(unbrokenMoney('—')).toBe('—');
  });
});
