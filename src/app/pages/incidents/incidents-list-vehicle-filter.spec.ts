import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IncidentsList } from './incidents-list';
import { VehicleIncidentsService } from '../../services/vehicle-incidents.service';
import { VehiclesService } from '../../services/vehicles.service';
import type { VehicleIncidentFilters } from '../../types/vehicle-incident.types';

/**
 * FEAT-0698 — `/sinistros?vehicleId=`: read from the URL, sent to
 * `GET /v1/vehicle-incidents`, shown as a chip, cleared by its "×", and the URL follows the
 * vehicle select too.
 */
describe('IncidentsList — vehicle filter from the URL', () => {
  const VEHICLE = '11111111-2222-4333-8444-555555555555';
  const OTHER = '99999999-2222-4333-8444-555555555555';
  /** A car the vehicle select does not list (sold, or beyond the loaded page). */
  const UNLISTED = '77777777-2222-4333-8444-555555555555';

  let list: ReturnType<typeof vi.fn>;
  let getVehicle: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    list = vi.fn(() => of({ content: [], page: 0, size: 20, total: 0 }));
    getVehicle = vi.fn((id: string) =>
      of(
        id === VEHICLE
          ? { id, plate: 'ABC1D23', brand: 'Fiat', model: 'Argo' }
          : { id, plate: 'XYZ9K88', brand: 'VW', model: 'Gol' },
      ),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'sinistros', component: IncidentsList }]),
        provideNoopAnimations(),
        {
          provide: VehicleIncidentsService,
          useValue: {
            items: signal([]),
            loading: signal(false),
            error: signal<string | null>(null),
            page: signal(0),
            size: signal(20),
            total: signal(0),
            list,
            remove: vi.fn(),
          },
        },
        {
          provide: VehiclesService,
          useValue: {
            list: vi.fn(() =>
              of({
                content: [
                  { id: VEHICLE, plate: 'ABC1D23', brand: 'Fiat', model: 'Argo' },
                  { id: OTHER, plate: 'XYZ9K88', brand: 'VW', model: 'Gol' },
                ],
                total: 2,
              }),
            ),
            getOne: getVehicle,
          },
        },
      ],
    });
  });

  async function open(url: string) {
    const harness = await RouterTestingHarness.create(url);
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness;
  }

  const lastFilters = () =>
    list.mock.calls[list.mock.calls.length - 1][0] as VehicleIncidentFilters;
  const chip = (h: RouterTestingHarness) =>
    h.routeNativeElement!.querySelector<HTMLElement>('[data-vehicle-filter-chip]');
  const vehicleParam = () =>
    TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParamMap.get('vehicleId');

  const select = (h: RouterTestingHarness) =>
    h.routeNativeElement!.querySelector<HTMLSelectElement>('#incidents-vehicle')!;

  it('reads ?vehicleId= and sends it; the select shows the car, so there is no chip too', async () => {
    const h = await open(`/sinistros?vehicleId=${VEHICLE}`);

    expect(lastFilters().vehicleId).toBe(VEHICLE);
    expect(select(h).value).toBe(VEHICLE);
    expect(chip(h)).toBeNull();
  });

  it('a car the select does not list shows as a chip with plate and model', async () => {
    const h = await open(`/sinistros?vehicleId=${UNLISTED}`);

    expect(lastFilters().vehicleId).toBe(UNLISTED);
    expect(chip(h)?.textContent).toContain('XYZ-9K88 · VW Gol');
  });

  it('without the param: no chip and no vehicle in the query', async () => {
    const h = await open('/sinistros');

    expect(lastFilters().vehicleId).toBeUndefined();
    expect(chip(h)).toBeNull();
  });

  it('the chip "×" clears the vehicle, reloads without it and drops it from the URL', async () => {
    const h = await open(`/sinistros?vehicleId=${UNLISTED}`);

    chip(h)!.querySelector<HTMLButtonElement>('[data-vehicle-filter-clear]')!.click();
    await h.fixture.whenStable();
    h.detectChanges();

    expect(lastFilters().vehicleId).toBeUndefined();
    expect(chip(h)).toBeNull();
    expect(vehicleParam()).toBeNull();
  });

  it('picking a car in the select writes it to the URL, without a duplicate chip', async () => {
    const h = await open('/sinistros');

    select(h).value = OTHER;
    select(h).dispatchEvent(new Event('change'));
    await h.fixture.whenStable();
    h.detectChanges();

    expect(lastFilters().vehicleId).toBe(OTHER);
    expect(vehicleParam()).toBe(OTHER);
    expect(chip(h)).toBeNull();
  });

  it('"Limpar filtros" also clears the vehicle from the URL', async () => {
    const h = await open(`/sinistros?vehicleId=${VEHICLE}`);

    const clear = Array.from(
      h.routeNativeElement!.querySelectorAll<HTMLButtonElement>('button'),
    ).find((b) => b.textContent?.trim() === 'Limpar filtros')!;
    clear.click();
    await h.fixture.whenStable();

    expect(lastFilters().vehicleId).toBeUndefined();
    expect(vehicleParam()).toBeNull();
  });
});
