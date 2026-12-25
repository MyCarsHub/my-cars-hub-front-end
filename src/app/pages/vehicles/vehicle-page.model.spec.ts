import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RentalListItemDto } from '../../types/rental.types';
import { daysFromToday, expiredChip, idleHero, rentedHero } from './vehicle-page.model';

/** 21:15 de 24/12 em Brasília; num aparelho em UTC já é dia 25. */
const NIGHT = new Date('2026-12-25T00:15:00Z');

describe('contas de dia da página do veículo: o dia é o de Brasília', () => {
  // O aparelho simulado está em UTC: assim o teste vale em qualquer fuso da máquina.
  beforeEach(() => {
    vi.spyOn(Date.prototype, 'getDate').mockImplementation(function (this: Date) {
      return this.getUTCDate();
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('conta de hoje em Brasília, antes e depois', () => {
    expect(daysFromToday('2026-12-24', NIGHT)).toBe(0);
    expect(daysFromToday('2026-12-31', NIGHT)).toBe(7);
    expect(daysFromToday('2026-12-23', NIGHT)).toBe(-1);
  });

  it('documento que vence hoje ainda não venceu', () => {
    expect(expiredChip('2026-12-24', NIGHT)).toBeNull();
    expect(expiredChip('2026-12-23', NIGHT)?.label).toBe('Vencido há 1 dia');
  });

  it('no dia da retirada o anel está cheio: a duração não depende do relógio', () => {
    const rental = {
      id: 'r1', driverName: 'Carlos', startDate: '2026-12-24', endDate: '2026-12-31', billingFrequency: 'WEEKLY',
    } as RentalListItemDto;
    expect(rentedHero(rental, null, NIGHT).ring).toMatchObject({ days: 7, percent: 100 });
  });

  it('o carro devolvido hoje está há 0 dias no pátio', () => {
    const rentals = { vehicleId: 'v1', lastEnd: '2026-12-24', reserved: null, failed: false };
    expect(idleHero('AVAILABLE', rentals, NIGHT).big).toBe('0 dias');
  });
});
