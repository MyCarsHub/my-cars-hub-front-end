import type { Observable } from 'rxjs';

import type { DriverService } from '../../services/driver.service';
import type { VehiclesService } from '../../services/vehicles.service';
import type { DriverFilters, DriverListItem } from '../../types/driver.types';
import type { PagedResponse } from '../../types/paged.types';
import type { VehicleFilters, VehicleListItem } from '../../types/vehicle.types';
import { EVERY_PAGE_SIZE, everyPage } from './every-page';

/*
 * The two ways a screen reads all the cars or all the drivers of the company, for a choice, a
 * filter or a name. Both stay out of the state of the Veículos and Motoristas lists.
 */

export function everyVehicle(
  vehicles: Pick<VehiclesService, 'list'>,
  filters: Omit<VehicleFilters, 'page' | 'size'>,
): Observable<PagedResponse<VehicleListItem>> {
  return everyPage((page) =>
    vehicles.list({ ...filters, page, size: EVERY_PAGE_SIZE }, { apart: true }),
  );
}

export function everyDriver(
  drivers: Pick<DriverService, 'list'>,
  filters: Omit<DriverFilters, 'page' | 'size'>,
): Observable<PagedResponse<DriverListItem>> {
  return everyPage((page) =>
    drivers.list({ ...filters, page, size: EVERY_PAGE_SIZE }, { apart: true }),
  );
}
