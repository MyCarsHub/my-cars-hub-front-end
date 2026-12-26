import type { LockedRow } from '../../components/form-field/locked-fields';
import { formatBrl } from '../../pipes/brl.pipe';
import type { RentalResponseDto } from '../../types/rental.types';
import { percentText } from '../../utils/owners-view';
import { periodWords } from './rental-wizard/wizard-format';

/** The money of a rental as text, part by part: for who reads it in a form and does not change it. */
export interface RentalMoneyRows {
  readonly rate: readonly LockedRow[];
  readonly deposit: readonly LockedRow[];
  readonly late: readonly LockedRow[];
  readonly extraKm: readonly LockedRow[];
  readonly billing: readonly LockedRow[];
}

function fineText(r: RentalResponseDto): string {
  if (!r.lateFineValue) return 'Sem multa';
  return r.lateFineType === 'FIXED' ? formatBrl(r.lateFineValue) : `${percentText(r.lateFineValue)}%`;
}

function interestText(r: RentalResponseDto): string {
  if (r.lateInterestPercentPerMonth) {
    return `${percentText(Math.round(r.lateInterestPercentPerMonth * 100))}% ao mês`;
  }
  return r.dailyInterestAmount ? `${formatBrl(r.dailyInterestAmount)} por dia` : 'Sem juros';
}

export function rentalMoneyRows(r: RentalResponseDto): RentalMoneyRows {
  const deposit = r.caucaoAmount ? formatBrl(r.caucaoAmount) : 'Sem caução';
  return {
    rate: [{ label: `Valor de cada ${periodWords(r.billingFrequency).lower}`, value: formatBrl(r.periodRate) }],
    deposit: [{ label: 'Caução', value: r.caucaoAmount && r.caucaoPaid ? `${deposit}, recebida` : deposit }],
    late: [
      { label: 'Multa por atraso', value: fineText(r) },
      { label: 'Juros por atraso', value: interestText(r) },
    ],
    extraKm: r.extraKmPrice ? [{ label: 'Cada km a mais', value: formatBrl(r.extraKmPrice) }] : [],
    billing: [{ label: 'Como cobrar', value: r.automaticCharge ? 'Cobrança automática' : 'Recebimento por fora' }],
  };
}
