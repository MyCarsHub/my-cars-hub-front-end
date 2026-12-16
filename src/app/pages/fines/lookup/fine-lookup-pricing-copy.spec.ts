import { describe, expect, it } from 'vitest';
import { lookupSettings } from './fine-lookup.testing';
import { monthlyTotalCents, perVehicleTotal } from './fine-lookup-pricing-copy';

describe('preço da busca de multas', () => {
  it('nunca solto: por veículo, vezes veículos, igual ao total', () => {
    expect(perVehicleTotal(536, 12, ' por mês').replace(/\s/g, ' ')).toBe(
      'R$ 5,36 por veículo × 12 veículos = R$ 64,32 por mês',
    );
    expect(perVehicleTotal(536, 1).replace(/\s/g, ' ')).toBe('R$ 5,36 por veículo × 1 veículo = R$ 5,36');
  });

  it('total mensal: o do servidor; sem ele, preço × veículos × buscas', () => {
    expect(monthlyTotalCents(lookupSettings(), 'BIWEEKLY')).toBe(12864);
    const s = lookupSettings({ estimatedMonthlyCents: undefined });
    expect(monthlyTotalCents(s, 'BIWEEKLY')).toBe(536 * 12 * 2);
  });
});
