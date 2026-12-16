import { describe, expect, it } from 'vitest';

import { CarPayout, Owner, OwnerPayoutSummary, PayoutFine } from '../types/owner.types';
import {
  carCountLabel,
  documentLabel,
  feeLabel,
  feeLine,
  feeKpi,
  feeTypeForSave,
  payoutFrequencyLabel,
  filterOwners,
  paidLast12,
  payoutTotals,
  rentedNowLabel,
  fineLine,
  initials,
  mergeOwners,
  parsePercent,
  payoutChip,
  percentText,
  rentDetail,
} from './owners-view';

function owner(id: string, name: string, extra: Partial<Owner> = {}): Owner {
  return {
    id,
    createdDate: '2026-03-02T10:00:00',
    fullName: name,
    cpfMasked: '***.***.**X-56',
    cnpjMasked: null,
    phone: '11984123377',
    email: null,
    pixKeyMasked: 'a***@exemplo.com',
    feeType: 'PERCENT',
    feeValue: 1500,
    payoutFrequency: 'MONTHLY',
    administratorName: null,
    consentAt: '2026-03-02T10:00:00',
    vehicleCount: 3,
    complete: true,
    ...extra,
  };
}

describe('owners-view', () => {
  it('initials: primeira e última palavra, como o avatar do canvas', () => {
    expect(initials('Antônio Ribeiro')).toBe('AR');
    expect(initials('Transportes Lima ME')).toBe('TM');
    expect(initials('  marta ')).toBe('M');
  });

  it('documentLabel: CPF primeiro, CNPJ quando só há CNPJ', () => {
    expect(documentLabel(owner('a', 'A'))).toBe('CPF ***.***.**X-56');
    expect(documentLabel(owner('a', 'A', { cpfMasked: null, cnpjMasked: '**.***.***/****-81' }))).toBe(
      'CNPJ **.***.***/****-81',
    );
  });

  it('carCountLabel: singular e plural', () => {
    expect(carCountLabel(1)).toBe('1 carro');
    expect(carCountLabel(3)).toBe('3 carros');
    expect(carCountLabel(0)).toBe('Nenhum carro');
  });

  it('percentText e parsePercent vão e voltam em centésimos de ponto', () => {
    expect(percentText(1500)).toBe('15');
    expect(percentText(1250)).toBe('12,5');
    expect(parsePercent('12,5')).toBe(1250);
    expect(parsePercent('15')).toBe(1500);
    expect(parsePercent('abc')).toBeNull();
    expect(parsePercent('101')).toBeNull();
  });

  it('feeLabel: porcentagem, valor fixo ou ainda sem taxa', () => {
    expect(feeLabel('PERCENT', 1500)).toBe('15% do aluguel');
    expect(feeLabel('FIXED_PER_CAR_PER_MONTH', 35000)).toBe('R$\u00a0350,00 por carro, por mês');
    expect(feeLabel(null, null)).toBe('Ainda não informada');
  });

  it('feeLabel segue a frequência na taxa fixa nova; a legada fica por mês', () => {
    expect(feeLabel('FIXED_PER_CAR_PER_PERIOD', 5000, 'WEEKLY')).toBe('R$\u00a050,00 por carro, por semana');
    expect(feeLabel('FIXED_PER_CAR_PER_PERIOD', 5000, 'BIWEEKLY')).toBe('R$\u00a050,00 por carro, por quinzena');
    expect(feeLabel('FIXED_PER_CAR_PER_PERIOD', 5000, 'MONTHLY')).toBe('R$\u00a050,00 por carro, por mês');
    expect(feeLabel('FIXED_PER_CAR_PER_MONTH', 5000, 'WEEKLY')).toBe('R$\u00a050,00 por carro, por mês');
    expect(feeKpi('FIXED_PER_CAR_PER_PERIOD', 5000, 'BIWEEKLY').detail).toBe('por carro, por quinzena');
    expect(feeTypeForSave(true)).toBe('FIXED_PER_CAR_PER_PERIOD');
    expect(feeTypeForSave(false)).toBe('PERCENT');
    expect(payoutFrequencyLabel('BIWEEKLY')).toBe('Quinzenal');
  });

  it('payoutChip: âmbar A repassar, verde Repassado', () => {
    expect(payoutChip('PENDING')).toEqual({ tone: 'amber', label: 'A repassar' });
    expect(payoutChip('PAID')).toEqual({ tone: 'green', label: 'Repassado' });
  });

  it('mergeOwners junta a lista com o mês e filterOwners filtra por nome e repasse (documento não: a máscara só tem 2 dígitos)', () => {
    const summary: OwnerPayoutSummary = {
      month: '2026-12',
      pendingCents: 486577,
      pendingCount: 1,
      paidCents: 298050,
      paidCount: 1,
      ownerCount: 2,
      owners: [
        { ownerId: 'a', ownerName: 'Antônio Ribeiro', month: '2026-12', carCount: 3, totalCents: 486577, status: 'PENDING', paidAt: null },
        { ownerId: 'm', ownerName: 'Marta Souza', month: '2026-12', carCount: 2, totalCents: 298050, status: 'PAID', paidAt: '2026-12-06T10:00:00' },
      ],
    };
    const rows = mergeOwners([owner('a', 'Antônio Ribeiro'), owner('m', 'Marta Souza', { cpfMasked: '***.***.**X-18' })], summary);
    expect(rows[0].payout?.totalCents).toBe(486577);
    expect(filterOwners(rows, 'antonio', 'ALL').map((r) => r.owner.id)).toEqual(['a']);
    expect(filterOwners(rows, 'marta', 'ALL').map((r) => r.owner.id)).toEqual(['m']);
    expect(filterOwners(rows, '18', 'ALL')).toEqual([]);
    expect(filterOwners(rows, '', 'PAID').map((r) => r.owner.id)).toEqual(['m']);
    expect(filterOwners(rows, '', 'PENDING').map((r) => r.owner.id)).toEqual(['a']);
    const incomplete = mergeOwners([owner('a', 'Antônio Ribeiro'), owner('m', 'Marta Souza', { complete: false })], summary);
    expect(filterOwners(incomplete, '', 'INCOMPLETE').map((r) => r.owner.id)).toEqual(['m']);
  });

  it('paidLast12 soma só os meses repassados da janela; feeKpi e rentedNowLabel', () => {
    const r = (month: string, totalCents: number, status: 'PAID' | 'PENDING') => ({
      ownerId: 'a', ownerName: 'A', month, carCount: 1, totalCents, status, paidAt: null,
    });
    const hist = [r('2026-12', 500, 'PENDING'), r('2026-11', 1000, 'PAID'), r('2026-01', 200, 'PAID'), r('2025-12', 9999, 'PAID')];
    expect(paidLast12(hist, '2026-12', '2026-01')).toEqual({ cents: 1200, months: 2, detail: 'em 2 meses' });
    expect(paidLast12([], '2026-12', '2026-01').detail).toBe('nenhum mês repassado');
    expect(feeKpi('PERCENT', 1500)).toEqual({ value: '15%', detail: 'do aluguel recebido' });
    expect(feeKpi('FIXED_PER_CAR_PER_MONTH', 35000)).toEqual({ value: 'R$\u00a0350,00', detail: 'por carro, por mês' });
    expect(feeKpi(null, null).value).toBe('—');
    expect(rentedNowLabel(['RENTED', 'AVAILABLE', 'RENTED'])).toBe('2 alugados agora');
    expect(rentedNowLabel([])).toBe('nenhum alugado agora');
  });

  it('payoutTotals soma os carros do mês', () => {
    const car = { rentCents: 1000, rentPayments: 2, expensesCents: 100, ownerFinesCents: 50, feeCents: 150 } as CarPayout;
    expect(payoutTotals([car, car])).toEqual({ rentCents: 2000, rentPayments: 4, costsCents: 300, finesCents: 100, feeCents: 300 });
  });

  it('rentDetail, feeLine e fineLine escrevem as linhas do repasse do mês', () => {
    const car = {
      rentCents: 260000,
      rentPayments: 4,
      feeType: 'PERCENT',
      feeValue: 1500,
      feeCents: 39000,
    } as CarPayout;
    expect(rentDetail(car)).toBe('4 pagamentos de R$\u00a0650,00');
    expect(rentDetail({ ...car, rentCents: 0, rentPayments: 0 })).toBe('Nenhum no mês');
    expect(rentDetail({ ...car, rentCents: 100, rentPayments: 3 })).toBe('3 pagamentos');
    expect(feeLine(car)).toBe('15% de R$\u00a02.600,00');
    expect(feeLine({ ...car, feeType: 'FIXED_PER_CAR_PER_MONTH', feeValue: 35000 })).toBe('Valor fixo por carro');

    const driverFine: PayoutFine = {
      description: 'excesso de velocidade',
      date: '2026-12-14',
      cents: 19523,
      payer: 'DRIVER',
      driverId: 'd1',
      driverName: 'Carlos Mendes',
      deductedCents: 0,
    };
    expect(fineLine(driverFine)).toEqual({
      title: 'Multa: excesso de velocidade',
      detail: '14/12 · paga o motorista: Carlos Mendes, que estava com o carro na infração',
    });
    expect(fineLine({ ...driverFine, payer: 'OWNER', driverName: null, deductedCents: 19523 }).detail).toBe(
      '14/12 · paga o proprietário',
    );
    expect(fineLine({ ...driverFine, payer: 'COMPANY', driverName: null }).detail).toBe(
      '14/12 · assumida pela locadora',
    );
    expect(fineLine({ ...driverFine, payer: 'PENDING', driverName: null }).detail).toBe(
      '14/12 · a decidir · sem desconto',
    );
  });
});
