import { describe, expect, it } from 'vitest';

import { ipvaSplitPreview } from '../vehicles/components/vehicle-ipva/ipva-split';
import { ipvaYearFromQuery } from '../vehicles/vehicle-detail-query';
import { ipvaYearOptions, plateLabel } from './ipva-fleet-list';

const money = (c: number) => `R$${c}`;

describe('ipva-fleet-list helpers', () => {
  it('offers next year, the current one and two before, newest first', () => {
    expect(ipvaYearOptions(2026)).toEqual([2027, 2026, 2025, 2024]);
  });

  it('formats Mercosul and old plates with the hyphen', () => {
    expect(plateLabel('abc1d23')).toBe('ABC-1D23');
    expect(plateLabel('')).toBe('—');
  });
});

describe('ipvaSplitPreview (shared with the vehicle Gerência)', () => {
  it('puts the leftover cents in the first installments, like the backend', () => {
    expect(ipvaSplitPreview(100_000, 3, money)).toBe(
      '1x de R$33334 e 2x de R$33333 — os centavos que sobram entram nas primeiras.',
    );
    expect(ipvaSplitPreview(90_000, 3, money)).toBe('3x de R$30000.');
    expect(ipvaSplitPreview(90_000, 1, money)).toBe('Cota única de R$90000.');
  });

  it('stays quiet while the input is not valid', () => {
    expect(ipvaSplitPreview(null, 3, money)).toBeNull();
    expect(ipvaSplitPreview(90_000, 13, money)).toBeNull();
    expect(ipvaSplitPreview(90_000, 1.5, money)).toBeNull();
  });
});

describe('ipvaYearFromQuery', () => {
  it('accepts only a four-digit year', () => {
    expect(ipvaYearFromQuery('2026')).toBe(2026);
    expect(ipvaYearFromQuery('26')).toBeNull();
    expect(ipvaYearFromQuery('2026x')).toBeNull();
    expect(ipvaYearFromQuery(null)).toBeNull();
  });
});
