import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { environment } from '../../environments/environment';
import { AdminVehicleBonusService } from './admin-vehicle-bonus.service';

describe('AdminVehicleBonusService', () => {
  const URL = `${environment.apiUrl}/admin/companies/co-1/vehicle-bonus`;
  let service: AdminVehicleBonusService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AdminVehicleBonusService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('save: PUT na rota da empresa com quantidade, data e motivo, e devolve o bônus', async () => {
    const pending = firstValueFrom(service.save('co-1', { quantity: 5, endsAt: '2027-03-31', reason: 'Parceria' }));
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ quantity: 5, endsAt: '2027-03-31', reason: 'Parceria' });
    const bonus = { quantity: 5, endsAt: '2027-03-31', reason: 'Parceria', grantedAt: '2026-12-01T15:00:00Z', active: true };
    req.flush(bonus);
    expect(await pending).toEqual(bonus);
  });

  it('save: data e motivo vazios vão como null, não omitidos', () => {
    service.save('co-1', { quantity: 1, endsAt: null, reason: null }).subscribe();
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ quantity: 1, endsAt: null, reason: null });
    req.flush({ quantity: 1, endsAt: null, reason: null, grantedAt: null, active: true });
  });

  it('remove: DELETE na mesma rota, sem corpo, aceita 204', async () => {
    const pending = firstValueFrom(service.remove('co-1'), { defaultValue: undefined });
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toBeNull();
    req.flush(null, { status: 204, statusText: 'No Content' });
    await expect(pending).resolves.toBeNull();
  });
});
