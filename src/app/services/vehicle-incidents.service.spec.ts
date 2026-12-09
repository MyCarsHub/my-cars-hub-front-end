import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../environments/environment';
import { VehicleIncidentsService } from './vehicle-incidents.service';
import type { VehicleIncident } from '../types/vehicle-incident.types';

const BASE = `${environment.apiUrl}/vehicle-incidents`;

/** A leitura do bloco Sinistro da página do carro (09/12). */
describe('VehicleIncidentsService.latestOpenForVehicle', () => {
  let service: VehicleIncidentsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(VehicleIncidentsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('pede o aberto CRIADO por último (não o de ocorrido mais recente) e busca o detalhe', () => {
    let result: VehicleIncident | null | undefined;
    service.latestOpenForVehicle('veh-1').subscribe((r) => (result = r));

    const list = http.expectOne((r) => r.url === BASE);
    expect(list.request.params.get('vehicleId')).toBe('veh-1');
    expect(list.request.params.get('resolutionStatus')).toBe('OPEN');
    expect(list.request.params.get('sort')).toBe('created_desc');
    expect(list.request.params.get('size')).toBe('1');
    list.flush({ content: [{ id: 'inc-9' }], page: 0, size: 1, total: 1 });

    const detail = { id: 'inc-9', description: 'Fogo' } as VehicleIncident;
    http.expectOne(`${BASE}/inc-9`).flush(detail);
    expect(result).toEqual(detail);
  });

  it('sem aberto devolve null e não busca detalhe', () => {
    let result: VehicleIncident | null | undefined;
    service.latestOpenForVehicle('veh-1').subscribe((r) => (result = r));
    http.expectOne((r) => r.url === BASE).flush({ content: [], page: 0, size: 1, total: 0 });
    expect(result).toBeNull();
  });

  it('não escreve no cache da lista de Sinistros', () => {
    service.latestOpenForVehicle('veh-1').subscribe();
    http.expectOne((r) => r.url === BASE).flush({ content: [{ id: 'inc-9' }], page: 0, size: 1, total: 1 });
    http.expectOne(`${BASE}/inc-9`).flush({ id: 'inc-9' });
    expect(service.items()).toEqual([]);
  });
});
