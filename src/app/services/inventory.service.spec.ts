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

  it('catálogo: cria, edita e lê; listas nulas viram vazias', () => {
    let items: unknown;
    svc.items().subscribe((l) => (items = l));
    http.expectOne(`${API}/inventory-items?includeInactive=false`).flush(null);
    expect(items).toEqual([]);

    svc.createItem({ name: 'Cabo', defaultQuantity: 1, sortOrder: null }).subscribe();
    const post = http.expectOne(`${API}/inventory-items`);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({ name: 'Cabo', defaultQuantity: 1, sortOrder: null });

    svc.updateItem('x', { name: 'Cabo', defaultQuantity: 2, active: true, sortOrder: 3 }).subscribe();
    const put = http.expectOne(`${API}/inventory-items/x`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ name: 'Cabo', defaultQuantity: 2, active: true, sortOrder: 3 });

    let owner: unknown;
    svc.ownerVehicle('v').subscribe((l) => (owner = l));
    http.expectOne(`${API}/owner-area/vehicles/v/inventory`).flush(null);
    expect(owner).toEqual([]);
    http.verify();
  });

  it('carro: lê o atual, filtra o histórico por item e apaga a foto', () => {
    svc.vehicle('v').subscribe();
    expect(http.expectOne(`${API}/vehicles/v/inventory`).request.method).toBe('GET');
    svc.history('v', 0, 20, 'i').subscribe();
    http.expectOne(`${API}/vehicles/v/inventory/history?page=0&size=20&itemId=i`);
    svc.deletePhoto('v', 'i', 'p').subscribe();
    expect(http.expectOne(`${API}/vehicles/v/inventory/i/photos/p`).request.method).toBe('DELETE');
    http.verify();
  });
});

