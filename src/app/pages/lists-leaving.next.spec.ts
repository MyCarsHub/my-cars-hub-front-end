import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BackLink } from '../components/core/back-link/back-link';
import { listReturn } from '../components/lists/list-return';
import { DriverService } from '../services/driver.service';
import { everyTestAsOwner } from '../services/staff-access.testing';
import { TenantResetRegistry } from '../services/tenant-reset.registry';
import { UiNext } from '../services/ui-next.service';
import { VehiclesService } from '../services/vehicles.service';
import { DriversList } from './drivers/drivers-list';
import { RentalsList } from './rentals/rentals-list';
import { VehiclesList } from './vehicles/vehicles-list';

/**
 * Leaving a list and coming back, with the real services and router: a late answer, a tap while
 * something is on its way, a page that failed and the way back from a record.
 */

@Component({
  imports: [BackLink],
  template: `<app-back-link [link]="list.link" label="Voltar" /><button (click)="list.go()">
      Sair
    </button>`,
})
class VehicleRecord {
  readonly list = listReturn('/veiculos');
}
@Component({ template: '' })
class Elsewhere {}

const API = '/v1/vehicles';
const row = (id: string) => ({
  id,
  plate: 'TST1A11',
  type: 'CAR',
  brand: 'Fiat',
  model: 'Argo',
  yearModel: 2023,
  licensingExpiration: null,
  status: 'AVAILABLE',
  createdDate: '2026-01-01',
  sold: false,
});
const answer = (page = 0, total = 60) => ({ content: [row(`p${page}`)], page, size: 20, total });

let arrive: () => void;

async function start(url: string, key = signal(true)) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: UiNext, useValue: { on: key.asReadonly(), enterShell: () => () => undefined } },
      provideRouter([
        { path: 'veiculos', component: VehiclesList },
        { path: 'motoristas', component: DriversList },
        { path: 'alugueis', component: RentalsList },
        { path: 'registro', component: VehicleRecord },
        {
          path: 'lento',
          component: Elsewhere,
          resolve: { x: () => new Promise<void>((done) => (arrive = done)) },
        },
      ]),
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  /** The request of the list itself, not of a count. */
  const asked = (path = API) =>
    http
      .match((r) => r.url.endsWith(path) && r.params.get('size') === '20')
      .filter((r) => !r.cancelled);
  const settle = async () => {
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  const el = () => harness.routeNativeElement as HTMLElement;
  const tab = (name: string) =>
    [...el().querySelectorAll<HTMLElement>('app-filter-chip-group button')].find((b) =>
      b.textContent!.includes(name),
    )!;
  return { http, router, harness, asked, settle, el, tab, key };
}

beforeEach(() => sessionStorage.clear());
everyTestAsOwner();
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
});

describe('leaving a list', () => {
  it('drops the request on its way, so its answer never reaches the shared list', async () => {
    const { harness, http } = await start('/veiculos');
    const [request] = http.match((r) => r.url.endsWith(API) && r.params.get('size') === '20');
    await harness.navigateByUrl('/registro');
    expect(request.cancelled).toBe(true);
    expect(TestBed.inject(VehiclesService).items()).toEqual([]);
    expect(TestBed.inject(VehiclesService).loading()).toBe(false);
  });

  it('the pickers of Aluguéis never write in the lists of Veículos and Motoristas', async () => {
    const { http, harness } = await start('/alugueis');
    const pickers = http.match(
      (r) => r.params.get('size') === '100' && !r.url.endsWith('/charges/due'),
    );
    expect(pickers).toHaveLength(2);
    expect(TestBed.inject(VehiclesService).loading()).toBe(false);
    pickers[0].flush({ content: [row('x')], page: 0, size: 100, total: 1 });
    expect(TestBed.inject(VehiclesService).items()).toEqual([]);
    await harness.navigateByUrl('/registro');
    expect(pickers[1].cancelled).toBe(true);
    expect(TestBed.inject(DriverService).items()).toEqual([]);
  });

  it('a search typed right before the tap neither cancels it nor comes back for the person', async () => {
    const { router, harness, el, settle } = await start('/veiculos');
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const field = el().querySelector<HTMLInputElement>('input[type="search"]')!;
    field.value = 'argo';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    const going = router.navigateByUrl('/lento');
    await vi.advanceTimersByTimeAsync(400);
    arrive();
    expect(await going).toBe(true);
    await vi.advanceTimersByTimeAsync(400);
    expect(router.url).toBe('/lento');
    harness.detectChanges();
  });

  it('a tab chosen while another page opens does not cancel it', async () => {
    const { router, settle, tab } = await start('/veiculos');
    await settle();
    const going = router.navigateByUrl('/lento');
    await new Promise((done) => setTimeout(done));
    tab('Alugados').click();
    arrive();
    expect(await going).toBe(true);
    expect(router.url).toBe('/lento');
  });
});

describe('coming back to a list', () => {
  it('retry asks for the page that failed and keeps it in the address', async () => {
    const { asked, router, settle, el } = await start('/veiculos?busca=argo&pagina=3');
    asked()[0].flush('x', { status: 500, statusText: 'x' });
    await settle();
    [...el().querySelectorAll<HTMLElement>('app-data-list button')]
      .find((b) => /Tentar/.test(b.textContent!))!
      .click();
    await settle();
    const [again] = asked();
    expect(again.request.params.get('page')).toBe('2');
    expect(router.url).toBe('/veiculos?busca=argo&pagina=3');
  });

  it('the record goes back to the filters and the page, by the link and by the button', async () => {
    const { asked, router, harness, settle, el, tab } = await start('/veiculos?busca=argo');
    asked()[0].flush(answer());
    await settle();
    tab('Alugados').click();
    await settle();
    asked()[0].flush(answer());
    await harness.navigateByUrl('/registro');
    const link = el().querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/veiculos?busca=argo&status=RENTED');
    link.click();
    await settle();
    expect(router.url).toBe('/veiculos?busca=argo&status=RENTED');
    expect(asked()[0].request.params.get('status')).toBe('RENTED');
    await harness.navigateByUrl('/registro');
    el().querySelector('button')!.click();
    await settle();
    expect(router.url).toBe('/veiculos?busca=argo&status=RENTED');
  });

  it('is the bare list when nothing was filtered, after another company, and with the key off', async () => {
    const { harness, el } = await start('/veiculos?busca=argo');
    TestBed.inject(TenantResetRegistry).run();
    await harness.navigateByUrl('/registro');
    expect(el().querySelector('a')!.getAttribute('href')).toBe('/veiculos');
    await harness.navigateByUrl('/veiculos');
    await harness.navigateByUrl('/registro');
    expect(el().querySelector('a')!.getAttribute('href')).toBe('/veiculos');
    TestBed.resetTestingModule();
    const off = await start('/veiculos?busca=argo', signal(false));
    await off.harness.navigateByUrl('/registro');
    expect(off.el().querySelector('a')!.getAttribute('href')).toBe('/veiculos');
  });
});

describe('the key arrives after the page', () => {
  it('reads the address and starts the totals then', async () => {
    const { asked, settle, key, http } = await start(
      '/veiculos?busca=argo&pagina=2',
      signal(false),
    );
    const [first] = asked();
    expect(first.request.params.get('page')).toBe('0');
    expect(http.match((r) => r.params.get('status') === 'RENTED')).toHaveLength(0);
    key.set(true);
    await settle();
    expect(first.cancelled).toBe(true);
    const [second] = asked();
    expect(second.request.params.get('q')).toBe('argo');
    expect(second.request.params.get('page')).toBe('1');
    expect(http.match((r) => r.params.get('status') === 'RENTED')).toHaveLength(1);
  });

  it('asks nothing twice when the address is bare', async () => {
    const { asked, settle, key } = await start('/motoristas', signal(false));
    expect(asked('/v1/drivers')).toHaveLength(1);
    key.set(true);
    await settle();
    expect(asked('/v1/drivers')).toHaveLength(0);
  });
});
