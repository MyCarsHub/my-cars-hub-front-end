import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../environments/environment';
import { OwnerPayoutEditService } from './owner-payout-edit.service';

const OWNER = `${environment.apiUrl}/owners/o1`;
const PERIOD = `${OWNER}/payout-periods/2026-12-07`;

describe('OwnerPayoutEditService', () => {
  let service: OwnerPayoutEditService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(OwnerPayoutEditService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lê os detalhes, os dias e os carros nas rotas do contrato', () => {
    service.details('o1', '2026-12-07').subscribe();
    service.days('o1', '2026-11-30', '2027-01-03').subscribe();
    service.carsSince('o1').subscribe();
    expect(http.expectOne(`${PERIOD}/details`).request.method).toBe('GET');
    http.expectOne(`${OWNER}/payout-days?from=2026-11-30&to=2027-01-03`);
    http.expectOne(`${OWNER}/cars-since`);
  });

  it('prévia e gravação das datas', () => {
    const dates = { start: '2026-12-07', end: '2026-12-20' };
    service.previewDates('o1', '2026-12-07', dates).subscribe();
    service.saveDates('o1', '2026-12-07', dates).subscribe();
    http.expectOne(`${PERIOD}/dates/preview?start=2026-12-07&end=2026-12-20`);
    const put = http.expectOne(`${PERIOD}/dates`).request;
    expect([put.method, put.body]).toEqual(['PUT', dates]);
  });

  it('editar o repasse marcado manda só o que mudou', () => {
    service.editPaid('o1', '2026-12-07', { paidOn: '2026-12-15' }).subscribe();
    const put = http.expectOne(`${PERIOD}/mark`).request;
    expect([put.method, put.body]).toEqual(['PUT', { paidOn: '2026-12-15' }]);
  });

  it('conta desde: um dia ou desde o início, exatamente um dos dois', () => {
    service.previewCarSince('o1', 'v1', null, null).subscribe();
    service.previewCarSince('o1', 'v1', '2026-12-01', '2026-12-07').subscribe();
    http.expectOne(`${OWNER}/cars-since/v1/preview`);
    http.expectOne(`${OWNER}/cars-since/v1/preview?since=2026-12-01&period=2026-12-07`);

    service.saveCarSince('o1', 'v1', '2026-12-01').subscribe();
    expect(http.expectOne(`${OWNER}/cars-since/v1`).request.body).toEqual({ since: '2026-12-01' });
    service.saveCarSince('o1', 'v1', null).subscribe();
    expect(http.expectOne(`${OWNER}/cars-since/v1`).request.body).toEqual({ fromBeginning: true });
  });
});
