import { describe, expect, it } from 'vitest';

import { daysUntil, nearDay } from './near-day';

describe('nearDay', () => {
  it('drops the year only while it cannot be a doubt', () => {
    expect(nearDay('2027-02-19', '2026-12-23')).toBe('19/02');
    expect(nearDay('2026-11-21T10:30:00', '2026-12-23')).toBe('21/11');
    expect(nearDay('2025-12-20', '2026-12-23')).toBe('20/12/2025');
    expect(nearDay(null, '2026-12-23')).toBe('—');
  });

  it('counts whole days, before and after', () => {
    expect(daysUntil('2026-12-28', '2026-12-23')).toBe(5);
    expect(daysUntil('2026-12-22', '2026-12-23')).toBe(-1);
  });
});
