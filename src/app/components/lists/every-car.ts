import { type Observable, map } from 'rxjs';

import type { VehiclesService } from '../../services/vehicles.service';
import type { VehicleListItem } from '../../types/vehicle.types';
import { everyVehicle } from './every-record';

/**
 * Every car of the company, by plate, for a list that names the car of each row or offers cars to
 * choose. `photos`: with the picture of each car.
 */
export function everyCar(
  vehicles: Pick<VehiclesService, 'list'>,
  photos = false,
): Observable<readonly VehicleListItem[]> {
  const filters = { sort: 'plate_asc' as const, ...(photos && { includePhoto: true }) };
  return everyVehicle(vehicles, filters).pipe(map((res) => res.content));
}
