import { describe, expect, it } from 'vitest';

import {
  carTitle,
  isOpenFine,
  toOwnerCar,
  toOwnerDriver,
  toOwnerFine,
  toOwnerPayoutMonth,
  toOwnerProfile,
  toWhoPays,
} from './owner-area-mapping';

describe('owner-area-mapping (DTO -> tela)', () => {
  it('perfil: nome do dono e quem administra; locadora ausente tem um rótulo', () => {
    expect(toOwnerProfile({ ownerName: ' Antônio ', companyName: 'Lima Frotas' })).toEqual({
      ownerName: 'Antônio',
      administratorName: 'Lima Frotas',
    });
    expect(toOwnerProfile({ ownerName: null, companyName: null }).administratorName).toBe('Sua locadora');
  });

  it('motorista: só o nome é garantido; o resto fica null quando a locadora não libera', () => {
    expect(toOwnerDriver({ name: 'Rafael', phone: null, email: '', documentMasked: null })).toEqual({
      name: 'Rafael', phone: null, email: null, documentMasked: null,
    });
    expect(toOwnerDriver({ name: 'Rafael', phone: '11999990000', email: 'r@x.com', documentMasked: '***.456.789-**' }))
      .toEqual({ name: 'Rafael', phone: '11999990000', email: 'r@x.com', documentMasked: '***.456.789-**' });
  });

  it('motorista sem nome não é mostrado', () => {
    expect(toOwnerDriver({ name: '  ', phone: '1199', email: null, documentMasked: null })).toBeNull();
    expect(toOwnerDriver(null)).toBeNull();
  });

  it('carro: título, status e aluguel atual (ou null)', () => {
    const car = toOwnerCar({
      id: 'v1', plate: 'ABC1D23', brand: 'Fiat', model: 'Argo', yearModel: 2022, status: 'RENTED',
      currentRental: { driver: { name: 'Rafael', phone: null, email: null, documentMasked: null }, startDate: '2026-12-01', endDate: null },
    });
    expect(car.title).toBe('Fiat Argo · 2022');
    expect(car.status).toBe('RENTED');
    expect(car.rental?.driver?.name).toBe('Rafael');
    expect(car.rental?.startDate).toBe('2026-12-01');
    const free = toOwnerCar({ id: 'v2', plate: 'XYZ', brand: null, model: null, yearModel: null, status: null, currentRental: null });
    expect(free.rental).toBeNull();
    expect(free.title).toBe('Carro');
    expect(free.status).toBe('AVAILABLE');
  });

  it('quem paga desconhecido vira PENDING (nunca afirma um pagador)', () => {
    expect(toWhoPays('OWNER')).toBe('OWNER');
    expect(toWhoPays('DRIVER')).toBe('DRIVER');
    expect(toWhoPays('COMPANY')).toBe('COMPANY');
    expect(toWhoPays('SOMEONE')).toBe('PENDING');
    expect(toWhoPays(null)).toBe('PENDING');
  });

  it('multa: valor, data, status, quem paga e motorista', () => {
    const fine = toOwnerFine({
      id: 'f1', vehicleId: 'v1', plate: 'ABC1D23', description: null, infractionDate: '2026-12-03T10:00:00',
      amountCents: 29347, status: 'PENDING', dueDate: '2027-01-10', whoPays: 'DRIVER',
      driver: { name: 'Rafael', phone: null, email: null, documentMasked: null },
    });
    expect(fine.description).toBe('Multa de trânsito');
    expect(fine.amountCents).toBe(29347);
    expect(fine.whoPays).toBe('DRIVER');
    expect(fine.driver?.name).toBe('Rafael');
    expect(isOpenFine(fine)).toBe(true);
    expect(isOpenFine({ status: 'PAID' })).toBe(false);
  });

  it('período pago em parte continua sendo em parte, nunca "a repassar"', () => {
    const period = { key: 'w1', start: '2026-12-28', end: '2027-01-03', totalCents: 53000, paidOn: '2026-12-29', carriedCents: 0, ownCents: 53000, paidInStart: null, paidInEnd: null };
    const month = toOwnerPayoutMonth({ month: '2027-01', status: 'PARTIAL', totalCents: 53000, paidAt: null, cars: [], periods: [{ ...period, status: 'PARTIAL' }, { ...period, status: 'OUTRO' }] });
    expect(month.periods.map((p) => p.status)).toEqual(['PARTIAL', 'PENDING']);
  });

  it('repasse: status desconhecido é A repassar, carros ausentes viram lista vazia', () => {
    const month = toOwnerPayoutMonth({ month: '2026-12', status: null, totalCents: 120000, paidAt: null, cars: null });
    expect(month.status).toBe('PENDING');
    expect(month.cars).toEqual([]);
    const paid = toOwnerPayoutMonth({
      month: '2026-11', status: 'PAID', totalCents: 90000, paidAt: '2026-12-05T09:00:00',
      cars: [{ plate: 'ABC', brand: 'Fiat', model: 'Argo', driverName: ' ', rentCents: 100000, expensesCents: 5000, ownerFinesCents: 0, feeCents: 5000, totalCents: 90000 }],
    });
    expect(paid.status).toBe('PAID');
    expect(paid.cars[0]).toEqual({
      plate: 'ABC', title: 'Fiat Argo', driverName: null, rentCents: 100000, expensesCents: 5000,
      ownerFinesCents: 0, feeCents: 5000, totalCents: 90000,
    });
  });

  it('repasse: PARTIAL passa, periods ausente vira lista vazia, status de período desconhecido é PENDING', () => {
    const base = { month: '2026-11', totalCents: 0, paidAt: null, cars: null };
    expect(toOwnerPayoutMonth({ ...base, status: 'PARTIAL' }).status).toBe('PARTIAL');
    expect(toOwnerPayoutMonth({ ...base, status: 'WHATEVER' }).status).toBe('PENDING');
    expect(toOwnerPayoutMonth({ ...base, status: 'NOT_RECEIVED' }).status).toBe('NOT_RECEIVED');
    expect(toOwnerPayoutMonth({ ...base, status: 'PAID' }).periods).toEqual([]);
    expect(toOwnerPayoutMonth({ ...base, status: 'PAID', periods: null }).periods).toEqual([]);
    const month = toOwnerPayoutMonth({
      ...base,
      status: 'PARTIAL',
      periods: [
        { key: 'w1', start: '2026-11-02', end: '2026-11-08', status: 'NOT_RECEIVED', totalCents: 0, paidOn: null },
        { key: 'w2', start: '2026-11-09', end: '2026-11-15', status: '???', totalCents: 500, paidOn: null },
      ],
    });
    expect(month.periods.map((p) => p.status)).toEqual(['NOT_RECEIVED', 'PENDING']);
  });

  it('carTitle junta o que existir', () => {
    expect(carTitle('Fiat', null)).toBe('Fiat');
    expect(carTitle(null, null, null)).toBe('Carro');
  });
});
