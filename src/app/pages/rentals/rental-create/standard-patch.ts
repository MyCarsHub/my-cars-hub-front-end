import type { RentalResponseDto } from '../../../types/rental.types';
import { percentText } from '../../../utils/owners-view';
import type { CreateRentalForm } from './create-form';
import { centsText } from './create-form';

/**
 * The money of the last rental of the car, in the fields of the new one. Everything that only who
 * changes charges may choose is turned off: deposit already received, discount and instalments.
 * `null` leaves the money empty, without asking for it.
 */
export function standardPatch(rental: RentalResponseDto | null): Parameters<CreateRentalForm['patchValue']>[0] {
  const fixedFine = rental?.lateFineType === 'FIXED';
  const fine = rental?.lateFineValue ?? 0;
  const interest = rental?.lateInterestPercentPerMonth ?? 0;
  return {
    periodRateReais: rental ? centsText(rental.periodRate) : '',
    caucaoReais: centsText(rental?.caucaoAmount ?? 0),
    caucaoPaid: false,
    caucaoDescOn: false,
    caucaoSplit: false,
    descOn: false,
    parcOn: false,
    lateFineType: fixedFine ? 'FIXED' : 'PERCENT',
    lateFineValue: fixedFine ? centsText(fine) : percentText(fine),
    lateInterestPercent: interest ? centsText(Math.round(interest * 100)) : '',
    extraKmPriceReais: rental?.extraKmPrice ? centsText(rental.extraKmPrice) : '',
    // The price of the extra km only goes with a limit: the same limit comes along.
    ...(rental?.extraKmPrice && { hasKmLimit: true, franchiseKm: String(rental.franchiseKm ?? '') }),
    automaticCharge: rental?.automaticCharge === true,
  };
}
