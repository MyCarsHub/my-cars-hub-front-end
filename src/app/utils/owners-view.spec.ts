import { describe, expect, it } from 'vitest';

import { Owner, OwnerPayoutSummary, PayoutFine } from '../types/owner.types';
import { PeriodOwnerRow } from '../types/owner-period.types';
import { periodContaining, shiftPeriod } from './payout-periods';
import {
  carCountLabel,
  documentLabel,
  feeLabel,
  feeKpi,
  feeTypeForSave,
  payoutFrequencyLabel,
  filterOwners,
  paidLast12,
  rentedNowLabel,
  fineLine,
  initials,
  mergeOwners,
  parsePercent,
  payoutChip,
  percentText,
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

  it('payoutChip: âmbar A repassar, azul Parcial, verde Repassado', () => {
    expect(payoutChip('PENDING')).toEqual({ tone: 'amber', label: 'A repassar' });
    expect(payoutChip('PARTIAL')).toEqual({ tone: 'blue', label: 'Parcial' });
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
    const partial = mergeOwners([owner('a', 'Antônio Ribeiro')], {
      ...summary,
      owners: [{ ...summary.owners[0], status: 'PARTIAL' }],
    });
    expect(filterOwners(partial, '', 'PENDING').map((r) => r.owner.id)).toEqual(['a']);
    expect(filterOwners(partial, '', 'PAID')).toEqual([]);
    const incomplete = mergeOwners([owner('a', 'Antônio Ribeiro'), owner('m', 'Marta Souza', { complete: false })], summary);
    expect(filterOwners(incomplete, '', 'INCOMPLETE').map((r) => r.owner.id)).toEqual(['m']);
  });

  it('paidLast12 soma só os períodos repassados da janela; feeKpi e rentedNowLabel', () => {
    const now = periodContaining('WEEKLY', '2026-12-16');
    const r = (back: number, totalCents: number, status: 'PAID' | 'PENDING'): PeriodOwnerRow => ({
      ownerId: 'a', ownerName: 'A', period: shiftPeriod(now, -back), carCount: 1, totalCents, status,
      paidOn: null, markedAt: null, carriedFromEarlierCents: 0,
    });
    // 51 semanas atrás ainda está na janela de 12 meses; 53 já não.
    const hist = [r(0, 500, 'PENDING'), r(1, 1000, 'PAID'), r(51, 200, 'PAID'), r(53, 9999, 'PAID')];
    expect(paidLast12(hist, '2026-12-16')).toEqual({ cents: 1200, count: 2, detail: 'em 2 repasses' });
    expect(paidLast12([], '2026-12-16').detail).toBe('nenhum repasse realizado');
    expect(feeKpi('PERCENT', 1500)).toEqual({ value: '15%', detail: 'do aluguel recebido' });
    expect(feeKpi('FIXED_PER_CAR_PER_MONTH', 35000)).toEqual({ value: 'R$\u00a0350,00', detail: 'por carro, por mês' });
    expect(feeKpi(null, null).value).toBe('—');
    expect(rentedNowLabel(['RENTED', 'AVAILABLE', 'RENTED'])).toBe('2 alugados agora');
    expect(rentedNowLabel([])).toBe('nenhum alugado agora');
  });

  it('fineLine escreve quem paga a multa', () => {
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
