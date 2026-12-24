import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fineRowNote } from '../../pages/fines/fine-row';
import { FinesList } from '../../pages/fines/fines-list';
import { IncidentsList } from '../../pages/incidents/incidents-list';
import { MaintenancesList } from '../../pages/maintenances/maintenances-list';
import { DashboardService } from '../../services/dashboard.service';
import { FineLookupSettingsService } from '../../services/fine-lookup-settings.service';
import { FinesService } from '../../services/fines.service';
import { MaintenancesService } from '../../services/maintenances.service';
import { VehicleIncidentsService } from '../../services/vehicle-incidents.service';
import { VehiclesService } from '../../services/vehicles.service';
import { everyCar } from './every-car';
import { everyPage } from './every-page';
import { openListPage } from './list-page.testing';

/** A fleet of 250, a hundred at a time: the server never gives more. */
const plate = (page: number) => `TST${page}A00`;
const fleet = () => ({
  list: vi.fn(({ page = 0 }: { page?: number; size?: number }, _options?: object) =>
    of({ content: [{ id: `c${page}`, plate: plate(page), brand: 'Fiat', model: 'Argo' }], page, size: 100, total: 250 }),
  ),
});

afterEach(() => TestBed.resetTestingModule());

describe('everyCar', () => {
  it('goes through the pages until the total, apart from the Veículos page when it has photos', () => {
    const vehicles = fleet();
    const plates: string[] = [];
    everyCar(vehicles as never, true).subscribe((cars) => plates.push(...cars.map((c) => c.plate)));
    expect(plates).toEqual([plate(0), plate(1), plate(2)]);
    expect(vehicles.list).toHaveBeenCalledTimes(3);
    expect(vehicles.list).toHaveBeenLastCalledWith(
      { page: 2, size: 100, sort: 'plate_asc', includePhoto: true },
      { apart: true },
    );
  });

  it('a page that fails keeps the ones that came, and an empty one ends it', () => {
    const got: number[] = [];
    everyPage((page) =>
      page ? throwError(() => new Error('500')) : of({ content: [1], page: 0, size: 100, total: 300 }),
    ).subscribe({ next: (more) => got.push(...more), error: () => undefined });
    expect(got).toEqual([1]);
    const ask = vi.fn((page: number) => of({ content: [], page, size: 100, total: 300 }));
    everyPage(ask).subscribe();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe('a list of a fleet over a hundred cars', () => {
  it('Multas: a driver whose name was not read yet is never "sem motorista"', () => {
    expect(fineRowNote(null, '2020-02-05', '2026-12-23', true)).toBe('Venceu em 05/02, com motorista');
    expect(fineRowNote(null, '2020-02-05', '2026-12-23')).toBe('Venceu em 05/02, sem motorista');
  });

  it.each([
    ['Multas', FinesList],
    ['Manutenções', MaintenancesList],
    ['Sinistros', IncidentsList],
  ])('%s offers every car in the filter', async (_name, page) => {
    const quiet = {
      items: signal([]), loading: signal(false), error: signal(null), page: signal(0), size: signal(20), total: signal(0),
      list: () => NEVER, query: () => NEVER, peek: () => NEVER, summary: () => NEVER,
    };
    const { el, settle } = await openListPage(page, '/lista', [
      { provide: FinesService, useValue: quiet },
      { provide: MaintenancesService, useValue: quiet },
      { provide: VehicleIncidentsService, useValue: quiet },
      { provide: DashboardService, useValue: { loadOverview: () => NEVER } },
      { provide: FineLookupSettingsService, useValue: { get: () => NEVER } },
      { provide: VehiclesService, useValue: fleet() },
    ]);
    el.querySelector<HTMLElement>('app-filter-button button')!.click();
    await settle();
    const words = [...document.querySelectorAll('option')].map((o) => o.textContent).join();
    expect(words).toContain('TST-0A00');
    expect(words).toContain('TST-2A00');
  });
});
