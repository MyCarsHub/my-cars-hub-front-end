import { daysBetween, rentalPeriod } from './rental-period';

const base = {
  startDate: '2026-10-07',
  endDate: '2027-01-13',
  status: 'ACTIVE' as const,
  activatedAt: '2026-10-07T11:00:00Z',
  completedAt: null,
  canceledAt: null,
};

describe('rentalPeriod', () => {
  it('counts civil days across the change of year', () => {
    expect(daysBetween('2026-10-07', '2027-01-13')).toBe(98);
  });

  it('says how many days went by and how many are left', () => {
    const view = rentalPeriod(base, '2026-12-21');
    expect(view.caption).toBe('75 de 98 dias, faltam 23');
    expect(Math.round(view.pct)).toBe(77);
  });

  it('never goes past the end of the bar', () => {
    const view = rentalPeriod(base, '2027-01-15');
    expect(view.pct).toBe(100);
    expect(view.caption).toBe('O prazo passou há 2 dias');
  });

  it('counts down to the start of a reservation', () => {
    const reserved = { ...base, status: 'RESERVED' as const, activatedAt: null };
    expect(rentalPeriod(reserved, '2026-10-05').caption).toBe('Começa em 2 dias');
    expect(rentalPeriod(reserved, '2026-10-07').caption).toBe('Começa hoje');
    expect(rentalPeriod(reserved, '2026-10-05').pct).toBe(0);
  });

  it('stops at the day it ended, and says so when the car never left', () => {
    const done = { ...base, status: 'COMPLETED' as const, completedAt: '2026-11-06' };
    expect(rentalPeriod(done, '2026-12-21').caption).toBe('Ficou 30 de 98 dias');
    const never = {
      ...base,
      status: 'CANCELED' as const,
      activatedAt: null,
      canceledAt: '2026-10-06',
    };
    expect(rentalPeriod(never, '2026-12-21').caption).toBe('O carro não saiu neste aluguel');
  });
});
