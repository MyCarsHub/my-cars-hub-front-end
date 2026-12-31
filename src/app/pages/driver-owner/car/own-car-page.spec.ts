import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { environment } from '../../../../environments/environment';
import { provideUiNextOn } from '../../../services/ui-next.testing';
import type { OwnCar } from '../../../types/own-car.types';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource, toDashboard } from '../../driver-finance/driver-finance.source';
import { FakeFinanceSource } from '../../driver-finance/driver-finance.testing';
import { OwnCarPage } from './own-car-page';
import { carTiles, dueRows } from './own-car-page.model';
import { carName, nameSize } from './own-car.model';
import { OWN_CAR, typeIn } from './own-car.testing';

const URL = `${environment.apiUrl}/driver/vehicle`;
const TODAY = '2026-12-21';

describe('Meu carro', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<OwnCarPage>;
  let finance: FakeFinanceSource;
  const host = () => fixture.nativeElement as HTMLElement;
  const text = () => host().textContent?.replace(/\s+/g, ' ') ?? '';

  function open(car: OwnCar | null | 'fail', mode: 'ok' | 'error' = 'ok'): void {
    finance = new FakeFinanceSource();
    finance.today = TODAY;
    finance.mode = mode;
    finance.contextValue = { firstName: 'Diego', licenseExpiry: '2028-08-14', rental: null };
    finance.items = [
      entry('INCOME', 412000, { km: 2600 }),
      entry('EXPENSE', 208000, { category: 'FUEL' }),
    ];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideUiNextOn(),
        { provide: DriverFinanceSource, useValue: finance },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(OwnCarPage);
    fixture.detectChanges();
    const req = http.expectOne(URL);
    if (car === 'fail') req.flush(null, { status: 500, statusText: 'x' });
    else req.flush(car, car ? {} : { status: 204, statusText: 'No Content' });
    if (car && car !== 'fail') {
      http.expectOne(`${environment.apiUrl}/driver/fines/summary`).flush({ openCount: 1, openCents: 13016 });
    }
    fixture.detectChanges();
  }

  const entry = (type: 'INCOME' | 'EXPENSE', amount: number, extra: object) => ({
    id: `${type}-${amount}`,
    date: '2026-12-10',
    type,
    category: 'RIDES',
    amount,
    app: null,
    rides: null,
    hours: null,
    km: null,
    odometerKm: null,
    notes: null,
    rentalId: null,
    ...extra,
  });

  afterEach(() => http.verify());

  it('shows the car, the month and what expires, and leads to the edit', () => {
    open(OWN_CAR);
    expect(host().querySelector('[data-car-fines]')!.textContent).toMatch(/1 em aberto, R\$\s130,16/);
    expect(host().querySelector('h1')?.textContent).toContain('Volkswagen Polo');
    expect(text()).toContain('TST-5M55, 2021, 48.180 km');
    expect(text()).toContain('Vence em 15/01/2027');
    expect(text()).toContain('Vence em 14/08/2028');
    expect(host().querySelector('a[href="/meu-carro/editar"]')).not.toBeNull();
  });

  it.each([
    ['alone, "O que vence" takes the whole line', OWN_CAR, false],
    ['with the registration to complete, the two share the line', { ...OWN_CAR, renavam: null }, true],
  ])('%s', (_name, car, shared) => {
    open(car);
    const side = host().querySelector('[data-car-side]')!;
    expect(side.querySelectorAll('app-list-group')).toHaveLength(shared ? 2 : 1);
    expect(side.classList.contains('@2xl:grid-cols-2')).toBe(shared);
  });

  it.each([
    ['Fiat', 'Argo', ''],
    ['Volkswagen', 'Polo', 'max-sm:[&_h1]:text-head-name'],
    ['Chevrolet', 'Onix Plus', 'max-sm:[&_h1]:text-2xl'],
  ])('%s %s: the name is only as small as one line of the phone asks', (brand, model, size) => {
    expect(nameSize(carName({ brand, model }))).toBe(size);
  });

  it('puts that size on the title of the page', () => {
    open(OWN_CAR);
    const page = host().querySelector('app-default-page-layout')!;
    expect(page.classList.contains('max-sm:[&_h1]:text-head-name')).toBe(true);
  });

  it('without a car, invites him to register it and asks for nothing else', () => {
    open(null);
    expect(text()).toContain('Cadastre o seu carro');
    expect(host().querySelector('a[href="/meu-carro/novo"]')).not.toBeNull();
    expect(host().querySelector('[data-car-tiles]')).toBeNull();
  });

  it('a failed read is an error with another try, never "you have no car"', () => {
    open('fail');
    expect(text()).not.toContain('Cadastre o seu carro');
    host().querySelector<HTMLButtonElement>('[data-load-retry]')!.click();
    http.expectOne(URL).flush(OWN_CAR);
    http.expectOne(`${environment.apiUrl}/driver/fines/summary`).flush(null, { status: 403, statusText: 'x' });
    fixture.detectChanges();
    expect(host().querySelector('h1')?.textContent).toContain('Volkswagen Polo');
  });

  it('the finance failing does not take the car away, and no number becomes zero', () => {
    open(OWN_CAR, 'error');
    expect(text()).toContain('TST-5M55');
    expect(carTiles(OWN_CAR, null, TODAY).slice(0, 3).map((t) => t.value)).toEqual([null, null, null]);
  });

  it('what was left says if the cost of the car is in it', () => {
    const left = (from: string, carCents: number) =>
      carTiles(
        OWN_CAR,
        toDashboard(
          {
            totals: { incomeCents: 21000, expenseCents: 9600, netCents: 11400 },
            today: { date: TODAY, profitCents: 11400 },
            breakdown: { incomeCents: 21000, expenseCents: 9600, rentAccruedCents: 0, leftCents: 11400 },
            breakEven: { costsCents: 9600, rentCents: 0, carCents, earnedCents: 21000 },
          },
          from,
          TODAY,
        ),
        TODAY,
      ).find((t) => t.label === 'Sobrou')!;
    const said = (t: { value: number | null; hint: string }) => [t.value, t.hint.replace(/\s/g, ' ')];
    expect(said(left(TODAY, 4000))).toEqual([7400, 'De R$ 210,00, já sem o carro']);
    expect(said(left('2026-12-01', 4000))).toEqual([11400, 'De R$ 210,00, sem contar o custo do carro']);
    expect(said(left('2026-12-01', 0))).toEqual([11400, 'De R$ 210,00']);
  });

  it('updates only the km, and the rest of the car goes back as it was', () => {
    open(OWN_CAR);
    host().querySelector<HTMLButtonElement>('app-actions-menu button')!.click();
    fixture.detectChanges();
    document.querySelector<HTMLButtonElement>('[data-car-km]')!.click();
    fixture.detectChanges();
    typeIn(document.body, 'own-car-km', '49000');
    document.querySelector<HTMLButtonElement>('[data-km-save]')!.click();
    const { id: _id, ...body } = OWN_CAR;
    const req = http.expectOne(`${URL}/car-1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ ...body, chassis: '', hodometer: 49000 });
    req.flush({ ...OWN_CAR, hodometer: 49000 });
    fixture.detectChanges();
    expect(text()).toContain('49.000 km');
  });
});

describe('what expires', () => {
  it('nearest first, without the paid IPVA and without what was not informed', () => {
    const car: OwnCar = { ...OWN_CAR, licensingExpiration: '2026-12-01' };
    expect(dueRows(car, '2028-08-14', TODAY).map((r) => [r.key, r.late])).toEqual([
      ['licensing', true],
      ['ipva', false],
      ['license', false],
    ]);
    expect(dueRows({ ...car, ipvaStatus: 'PAID', licensingExpiration: null }, null, TODAY)).toEqual([]);
  });
});
