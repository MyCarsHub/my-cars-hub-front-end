import type { RentalListItemDto } from '../../../types/rental.types';
import { formatPlate, formatVehicleLabel } from '../../../utils/display-format';

/** "ABC-1D23, Fiat Argo"; vazio quando a linha não traz o carro. */
export function rentalCar(rental: RentalListItemDto): string {
  return [formatPlate(rental.vehiclePlate), formatVehicleLabel(rental.vehicleBrand, rental.vehicleModel)]
    .filter((part) => part && part !== '—')
    .join(', ');
}
