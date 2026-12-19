import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InspectionsList } from './inspections-list';
import { InspectionsService } from '../../services/inspections.service';
import { InspectionScheduleService } from '../../services/inspection-schedule.service';
import { VehiclesService } from '../../services/vehicles.service';
import { RentalService } from '../rentals/rental.service';

/**
 * FEAT-0698 — `/vistorias?vehicleId=`: the vehicle detail links here narrowed to one car.
 * Read from the URL, sent to `GET /v1/inspections`, shown as a chip, cleared by its "×" and
 * by "Limpar filtros", and the URL follows every change.
 */
describe('InspectionsList — vehicle filter from the URL', () => {
  const VEHICLE = '11111111-2222-4333-8444-555555555555';

  let listSpy: ReturnType<typeof vi.fn>;
  let getVehicle: ReturnType<typeof vi.fn>;
  let summarySpy: ReturnType<typeof vi.fn>;

  function signInAs(role: string): void {
    const payload = { role, exp: Math.floor(Date.now() / 1000) + 3600 };
    const b64 = btoa(JSON.stringify(payload))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    sessionStorage.setItem('token', `header.${b64}.signature`);
  }

  beforeEach(() => {
    signInAs('OWNER');
    summarySpy = vi
      .fn()
      .mockReturnValue(of({ submitted: 0, pending: 0, approved: 0, rejected: 0 }));
    listSpy = vi.fn().mockReturnValue(of({ content: [], page: 0, size: 20, total: 0 }));
    getVehicle = vi
      .fn()
      .mockReturnValue(of({ id: VEHICLE, plate: 'ABC1D23', brand: 'fiat', model: 'argo' }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'vistorias', component: InspectionsList }]),
        provideNoopAnimations(),
        {
          provide: InspectionsService,
          useValue: {
            items: signal([]),
            total: signal(0),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            loading: signal(false),
            list: listSpy,
            summary: summarySpy,
            getOne: vi.fn(),
          },
        },
        {
          provide: InspectionScheduleService,
          useValue: { listForCompany: vi.fn().mockReturnValue(of([])) },
        },
        {
          provide: VehiclesService,
          useValue: {
            list: vi.fn().mockReturnValue(of({ content: [], page: 0, size: 100, total: 0 })),
            getOne: getVehicle,
          },
        },
        {
          provide: RentalService,
          useValue: { list: vi.fn().mockReturnValue(of({ content: [], total: 0 })) },
        },
      ],
    });
  });

  afterEach(() => sessionStorage.clear());

  async function open(url: string) {
    const harness = await RouterTestingHarness.create(url);
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness;
  }

  const lastQuery = () =>
    listSpy.mock.calls[listSpy.mock.calls.length - 1][0] as Record<string, unknown>;
  const chip = (h: RouterTestingHarness) =>
    h.routeNativeElement!.querySelector<HTMLElement>('[data-vehicle-filter-chip]');
  const vehicleParam = () =>
    TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParamMap.get('vehicleId');

  it('reads ?vehicleId=, sends it to the API and names the car in the chip', async () => {
    const h = await open(`/vistorias?vehicleId=${VEHICLE}`);

    expect(lastQuery()['vehicleId']).toBe(VEHICLE);
    expect(getVehicle).toHaveBeenCalledWith(VEHICLE);
    expect(chip(h)?.textContent).toContain('ABC-1D23 · Fiat Argo');
  });

  it('without the param: no chip and no vehicle in the query', async () => {
    const h = await open('/vistorias');

    expect(lastQuery()['vehicleId']).toBeUndefined();
    expect(chip(h)).toBeNull();
    expect(getVehicle).not.toHaveBeenCalled();
  });

  it('the chip "×" clears the vehicle, reloads without it and drops it from the URL', async () => {
    const h = await open(`/vistorias?vehicleId=${VEHICLE}&tab=x`);

    chip(h)!.querySelector<HTMLButtonElement>('[data-vehicle-filter-clear]')!.click();
    await h.fixture.whenStable();
    h.detectChanges();

    expect(lastQuery()['vehicleId']).toBeUndefined();
    expect(chip(h)).toBeNull();
    expect(vehicleParam()).toBeNull();
    // Other params survive: `merge`, not a reset of the query string.
    expect(TestBed.inject(Router).url).toContain('tab=x');
  });

  it('"Limpar filtros" also clears the vehicle', async () => {
    const h = await open(`/vistorias?vehicleId=${VEHICLE}`);

    h.routeNativeElement!.querySelector<HTMLButtonElement>('[data-clear-filters]')!.click();
    await h.fixture.whenStable();

    expect(lastQuery()['vehicleId']).toBeUndefined();
    expect(vehicleParam()).toBeNull();
  });

  it('a value that is not a UUID is ignored and removed from the URL (the API would 400)', async () => {
    await open('/vistorias?vehicleId=not-a-uuid');

    expect(lastQuery()['vehicleId']).toBeUndefined();
    expect(getVehicle).not.toHaveBeenCalled();
    expect(vehicleParam()).toBeNull();
  });

  it('when the car cannot be read the chip still shows, with a generic label', async () => {
    getVehicle.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    const h = await open(`/vistorias?vehicleId=${VEHICLE}`);

    expect(lastQuery()['vehicleId']).toBe(VEHICLE);
    expect(chip(h)?.textContent).toContain('Veículo selecionado');
  });

  it('the driver page has no chip, so the param does not narrow his list', async () => {
    signInAs('DRIVER');
    await open(`/vistorias?vehicleId=${VEHICLE}`);

    expect(lastQuery()['vehicleId']).toBeUndefined();
    // No GET /vehicles/{id} at all: it is 403 for the driver.
    expect(getVehicle).not.toHaveBeenCalled();
  });
  it('the KPI tiles count only that car while the filter is on, and the company again once cleared', async () => {
    const h = await open(`/vistorias?vehicleId=${VEHICLE}`);
    expect(summarySpy).toHaveBeenLastCalledWith({ vehicleId: VEHICLE });

    chip(h)!.querySelector<HTMLButtonElement>('[data-vehicle-filter-clear]')!.click();
    await h.fixture.whenStable();

    expect(summarySpy).toHaveBeenLastCalledWith();
  });

  it('without the param the tiles stay company-wide', async () => {
    await open('/vistorias');
    expect(summarySpy).toHaveBeenCalledWith();
    expect(summarySpy).not.toHaveBeenCalledWith(
      expect.objectContaining({ vehicleId: expect.anything() }),
    );
  });
});
