import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DriverRentalChargesService } from '../../services/driver-rental-charges.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { DriverDashboard } from './driver-dashboard';
import { DRIVER_FINANCE_TODAY, DriverFinanceSource } from './driver-finance.source';
import { FakeFinanceSource, TODAY } from './driver-finance.testing';
import { environment } from '../../../environments/environment';

const URL = `${environment.apiUrl}/driver/company-badge`;

/**
 * Prancha `SelosMotoristaCel` (07/12): o nome da locadora com o selo "Locadora verificada
 * MyCarsHub" no cartão "Aluguel da semana", só quando verificada.
 */
describe.each(LOOKS)('DriverDashboard — locadora verificada no «Aluguel da semana», $look', ({ next }) => {
  let source: FakeFinanceSource;
  const charges = { list: vi.fn((_id: string) => of([] as unknown[])) };

  function mount(listed: boolean) {
    if (listed) sessionStorage.setItem('features', JSON.stringify(['COMPANY_ACHIEVEMENTS']));
    TestBed.configureTestingModule({
      imports: [DriverDashboard],
      providers: [
        provideRouter([]),
        ...lookProviders(next),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: DriverFinanceSource, useValue: source },
        { provide: DRIVER_FINANCE_TODAY, useValue: () => TODAY },
        { provide: DriverRentalChargesService, useValue: charges },
      ],
    });
    const fixture = TestBed.createComponent(DriverDashboard);
    fixture.detectChanges();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => {
    sessionStorage.clear();
    source = new FakeFinanceSource();
    source.contextValue = {
      firstName: 'João',
      licenseExpiry: null,
      rental: {
        rentalId: 'rental-1',
        vehicleLabel: 'Mobi',
        plate: null,
        periodAmount: 38500,
        periodDays: 7,
        startDate: '2026-12-01',
        nextCharge: null,
        charges: [],
      },
    };
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    sessionStorage.clear();
  });

  it('chave desligada: o cartão fica como antes e nada é buscado', () => {
    const { host } = mount(false);
    TestBed.inject(HttpTestingController).expectNone(URL);
    expect(host.querySelector(`app-driver-next-charge${next ? '' : '[data-cover]'}`)).not.toBeNull();
    expect(host.querySelector('app-driver-company-badge')).toBeNull();
  });

  it('verificada: nome da locadora com o selo, dentro do «Aluguel da semana»', () => {
    const { fixture, host } = mount(true);
    TestBed.inject(HttpTestingController)
      .expectOne(URL)
      .flush({ companyName: 'Locadora Exemplo', verified: true });
    fixture.detectChanges();

    const card = host.querySelector('[data-driver-next-charge]')!;
    const badge = card.querySelector('[data-company-badge]')!;
    expect(badge).not.toBeNull();
    expect(badge.textContent).toContain('Locadora Exemplo');
    expect(badge.textContent).toContain('verificada MyCarsHub');
    const svg = badge.querySelector('svg')!;
    expect(svg.getAttribute('width')).toBe('24');
    expect(svg.getAttribute('aria-label')).toBe('Locadora verificada MyCarsHub');
    // logo abaixo do título do cartão
    const above = badge.closest('app-driver-company-badge')!.previousElementSibling!;
    expect(above.textContent).toContain(next ? 'Nenhuma cobrança em aberto' : 'Aluguel da semana');
  });

  it('não verificada: nada aparece', () => {
    const { fixture, host } = mount(true);
    TestBed.inject(HttpTestingController)
      .expectOne(URL)
      .flush({ companyName: 'Locadora Exemplo', verified: false });
    fixture.detectChanges();
    expect(host.querySelector('[data-company-badge]')).toBeNull();
  });

  it('GET falho: nada aparece e o cartão segue', () => {
    const { fixture, host } = mount(true);
    TestBed.inject(HttpTestingController)
      .expectOne(URL)
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(host.querySelector('[data-company-badge]')).toBeNull();
    expect(host.querySelector('[data-driver-next-charge]')!.textContent).toContain(
      'Aluguel da semana',
    );
  });
});
