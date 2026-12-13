import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import type { RentalResponseDto } from '../../types/rental.types';
import { RentalDetail } from './rental-detail';

/**
 * FEAT-0596 — o detalhe do aluguel ganha "Multas do período" (as multas ligadas a este
 * aluguel) e o card "Período" saiu para um componente filho sem mudar o que mostra.
 */
const RENTAL_ID = 'r-1';
const RENTAL = {
  id: RENTAL_ID,
  vehicleId: 'v-1',
  driverId: 'd-1',
  startDate: '2026-11-28',
  endDate: '2026-12-12',
  periodRate: 10_000,
  totalAmount: 140_000,
  caucaoAmount: 0,
  caucaoPaid: false,
  status: 'ACTIVE',
  billingFrequency: 'WEEKLY',
  automaticCharge: false,
  notes: null,
  initialKm: null,
  pickupDate: null,
  firstPaymentDate: null,
  dailyInterestAmount: null,
  lateFineType: null,
  lateFineValue: null,
  contractSource: null,
  franchiseKm: null,
  returnFuelPolicy: null,
  charges: [],
  createdAt: '2026-11-28T00:00:00Z',
  modifiedAt: '2026-11-28T00:00:00Z',
} as unknown as RentalResponseDto;

const FINE = {
  id: 'f-1',
  vehicleId: 'v-1',
  driverId: 'd-1',
  description: 'Excesso de velocidade até 20%',
  infractionDate: '2026-12-02T14:37:00',
  amountCents: 13_016,
  severity: 'MEDIA',
  status: 'PENDING',
  dueDate: null,
  createdDate: '2026-12-02T15:00:00',
  source: 'DIRECTD',
  rentalId: RENTAL_ID,
};

function signInAsOwner(): void {
  const payload = { role: 'OWNER', exp: Math.floor(Date.now() / 1000) + 3600 };
  const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  sessionStorage.setItem('token', `header.${b64}.signature`);
}

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('RentalDetail — Multas do período (FEAT-0596)', () => {
  afterEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('lista as multas ligadas ao aluguel, cada uma abrindo o próprio detalhe', async () => {
    sessionStorage.clear();
    signInAsOwner();
    TestBed.configureTestingModule({
      imports: [RentalDetail],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: (k: string) => (k === 'id' ? RENTAL_ID : null) },
              queryParamMap: { get: () => null },
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(RentalDetail);
    const http = TestBed.inject(HttpTestingController);
    await settle(fixture);
    http.expectOne(`${environment.apiUrl}/rentals/${RENTAL_ID}`).flush(RENTAL);
    await settle(fixture);

    const finesReq = http.expectOne(
      (r) => r.url === `${environment.apiUrl}/fines` && r.params.get('rentalId') === RENTAL_ID,
    );
    finesReq.flush({ content: [FINE], total: 1, page: 0, size: 10 });
    for (const req of http.match(() => true)) {
      req.flush(req.request.url.includes('signature') ? null : []);
    }
    await settle(fixture);

    const host = fixture.nativeElement as HTMLElement;
    const section = host.querySelector('app-linked-fines-card') as HTMLElement;
    expect(section.textContent).toContain('Multas do período');
    const row = section.querySelector('a[data-linked-fine]') as HTMLAnchorElement;
    expect(row.getAttribute('href')).toBe('/multas/f-1');
    expect(row.textContent).toContain('achada na consulta');
    // O card Período, agora filho, continua com início, fim e total.
    expect(host.querySelector('app-rental-period-card')?.textContent).toContain('14 dia(s)');
  });
});
