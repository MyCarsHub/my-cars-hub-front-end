import { RentalChargeDto } from '../../types/rental.types';

const DEAD = ['CANCELED', 'REFUNDED', 'RELEASED', 'RENEGOTIATED', 'LOSS'];

/** Parcela de aluguel ou de acordo ainda viva: a regra do servidor para "cronograma emitido". */
export function isLiveRentalCharge(charge: Pick<RentalChargeDto, 'kind' | 'status'>): boolean {
  return (
    (charge.kind === 'RENTAL_PERIOD' || charge.kind === 'RENTAL_TOTAL' || charge.kind === 'AGREEMENT') &&
    !DEAD.includes(charge.status)
  );
}
