import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { UiNext } from '../../services/ui-next.service';
import type { RentalResponseDto } from '../../types/rental.types';
import { RentalDetail } from './rental-detail';

const BASE = `${environment.apiUrl}/rentals`;

const rental = (id: string, over: Partial<RentalResponseDto> = {}): RentalResponseDto =>
  ({
    id,
    vehicleId: `v-${id}`,
    driverId: `d-${id}`,
    startDate: '2026-11-24',
    endDate: '2026-12-22',
    periodRate: 60_000,
    totalAmount: 240_000,
    caucaoAmount: 120_000,
    caucaoPaid: false,
    status: 'ACTIVE',
    billingFrequency: 'WEEKLY',
    automaticCharge: true,
    notes: null,
    charges: [],
    createdAt: '2026-11-24T00:00:00Z',
    modifiedAt: '2026-11-24T00:00:00Z',
    ...over,
  }) as RentalResponseDto;

function signIn(role: string): void {
  const payload = { role, exp: Math.floor(Date.now() / 1000) + 3600 };
  sessionStorage.setItem('token', `h.${btoa(JSON.stringify(payload)).replace(/=+$/, '')}.s`);
}

async function settle(fixture: ComponentFixture<RentalDetail>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

async function mount(on: boolean, role = 'OWNER') {
  sessionStorage.clear();
  signIn(role);
  const params = new BehaviorSubject(convertToParamMap({ id: 'r-1' }));
  TestBed.configureTestingModule({
    imports: [RentalDetail],
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideNoopAnimations(),
      { provide: UiNext, useValue: { on: signal(on) } },
      {
        provide: ActivatedRoute,
        useValue: {
          paramMap: params,
          snapshot: { paramMap: params.value, queryParamMap: convertToParamMap({}) },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(RentalDetail);
  const http = TestBed.inject(HttpTestingController);
  await settle(fixture);
  const host: HTMLElement = fixture.nativeElement;
  return { fixture, http, params, host };
}

/** Answers what the page asked; a pattern in `keep` leaves those requests on their way. */
function answer(http: HttpTestingController, keep?: string) {
  return http
    .match((r) => r.method === 'GET')
    .filter((req) => {
      if (keep && req.request.url.includes(keep)) return true;
      if (!req.cancelled) req.flush(req.request.url.includes('signature') ? null : []);
      return false;
    });
}

describe('RentalDetail in the new look', () => {
  afterEach(() => sessionStorage.clear());

  it('one card holds the deposit and the charges, and the deposit comes first', async () => {
    const { fixture, http, host } = await mount(true);
    http.expectOne(`${BASE}/r-1`).flush(
      rental('r-1', {
        charges: [
          {
            id: 'c-1',
            kind: 'RENTAL_PERIOD',
            periodIndex: 0,
            amount: 60_000,
            status: 'PENDING',
            dueDate: '2099-01-01',
          },
        ] as RentalResponseDto['charges'],
      }),
    );
    await settle(fixture);
    const rows = [...host.querySelectorAll('[data-testid=charge-row]')].map((r) => r.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Caução');
    expect(rows[1]).toContain('Semana 1');
  });

  it('today: the new card and the new actions are not there', async () => {
    const { fixture, http, host } = await mount(false);
    http.expectOne(`${BASE}/r-1`).flush(rental('r-1'));
    await settle(fixture);
    expect(host.querySelector('app-rental-charges-card')).toBeNull();
    expect(host.querySelector('app-rental-head-actions')).toBeNull();
    expect(host.querySelector('h1')?.textContent).toContain('Detalhes do aluguel');
  });

  it('the driver sees neither the charges nor the actions of the company', async () => {
    const { fixture, http, host } = await mount(true, 'DRIVER');
    http.expectOne(`${BASE}/r-1`).flush(rental('r-1'));
    await settle(fixture);
    expect(host.querySelector('app-rental-charges-card')).toBeNull();
    expect(host.querySelector('app-rental-head-actions')).toBeNull();
    expect(host.querySelector('app-detail-actions')).toBeNull();
  });

  it('an answer of the previous rental never lands on the next one', async () => {
    const { fixture, http, params, host } = await mount(true);
    http.expectOne(`${BASE}/r-1`).flush(rental('r-1'));
    await settle(fixture);
    const [late] = answer(http, '/drivers/d-r-1');
    expect(late).toBeDefined();

    params.next(convertToParamMap({ id: 'r-2' }));
    await settle(fixture);

    expect(late.cancelled).toBe(true);
    http.expectOne(`${BASE}/r-2`).flush(rental('r-2', { notes: 'Outro aluguel' }));
    await settle(fixture);
    expect(host.textContent).toContain('Outro aluguel');
  });

  it('leaving before the first answer cancels it', async () => {
    const { http, fixture } = await mount(true);
    const first = http.expectOne(`${BASE}/r-1`);
    fixture.destroy();
    expect(first.cancelled).toBe(true);
  });
});
