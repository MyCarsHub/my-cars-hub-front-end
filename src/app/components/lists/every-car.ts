import type { Observable } from 'rxjs';

import type { VehiclesService } from '../../services/vehicles.service';
import type { VehicleListItem } from '../../types/vehicle.types';
import { EVERY_PAGE_SIZE, everyPage } from './every-page';

/**
 * Every car of the company, by plate, for a list that names the car of each row or offers cars to
 * choose. `photos`: with the picture of each car, and without replacing the list of the Veículos page.
 */
export function everyCar(
  vehicles: Pick<VehiclesService, 'list'>,
  photos = false,
): Observable<readonly VehicleListItem[]> {
  const all = { size: EVERY_PAGE_SIZE, sort: 'plate_asc' as const };
  return everyPage((page) =>
    photos
      ? vehicles.list({ page, ...all, includePhoto: true }, { apart: true })
      : vehicles.list({ page, ...all }),
  );
}
