import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../environments/environment';
import { InventoryService } from './inventory.service';

const API = environment.apiUrl;

describe('InventoryService', () => {
  let svc: InventoryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    svc = TestBed.inject(InventoryService);
    http = TestBed.inject(HttpTestingController);
  });

  it('rotas do PR #754', () => {
    svc.items(true).subscribe();
    expect(http.expectOne(`${API}/inventory-items?includeInactive=true`).request.method).toBe('GET');
    svc.disableItem('x').subscribe();
    expect(http.expectOne(`${API}/inventory-items/x`).request.method).toBe('DELETE');
    svc.update('v', { source: 'CHECKIN', rentalId: 'r', inspectionId: null, items: [] }).subscribe();
    const put = http.expectOne(`${API}/vehicles/v/inventory`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body.source).toBe('CHECKIN');
    svc.history('v', 2, 20).subscribe();
    http.expectOne(`${API}/vehicles/v/inventory/history?page=2&size=20`);
    svc.rentalDiff('r').subscribe();
    http.expectOne(`${API}/rentals/r/inventory-diff`);
    svc.ownerVehicle('v').subscribe();
    http.expectOne(`${API}/owner-area/vehicles/v/inventory`);
    svc.uploadPhoto('v', 'i', new File(['x'], 'a.jpg')).subscribe();
    const up = http.expectOne(`${API}/vehicles/v/inventory/i/photos`);
    expect((up.request.body as FormData).get('file')).toBeInstanceOf(File);
    http.verify();
  });
});
