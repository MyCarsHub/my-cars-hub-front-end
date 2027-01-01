import { describe, expect, it } from 'vitest';

import { billableDays, periodCount } from './wizard-math';

describe('wizard-math — contas do protótipo', () => {
  it('fim exclusivo: 16/11/2026 a 07/02/2027 são 12 semanas', () => {
    expect(billableDays('2026-11-16', '2027-02-07')).toBe(83);
    expect(periodCount('2026-11-16', '2027-02-07', 'WEEKLY')).toBe(12);
  });
});
