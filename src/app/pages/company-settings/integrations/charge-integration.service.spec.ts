import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Observable } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { TenantResetRegistry } from '../../../services/tenant-reset.registry';
import { ChargeIntegrationService } from './charge-integration.service';
import type { ConnectChargeIntegrationRequest } from './charge-integration.types';

const CONNECTED = { connected: true, provider: 'asaas' };
const isCharge = (r: { url: string }) => r.url.endsWith('/integrations/charge');

describe('ChargeIntegrationService', () => {
  let service: ChargeIntegrationService;
  let http: HttpTestingController;
  const switchCompany = () => TestBed.inject(TenantResetRegistry).run();

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ChargeIntegrationService);
    http = TestBed.inject(HttpTestingController);
  });

  it('o estado da integração de uma empresa não aparece na seguinte', () => {
    service.load().subscribe();
    http.expectOne(isCharge).flush(CONNECTED);
    expect(service.status()).not.toBeNull();
    switchCompany();
    expect(service.status()).toBeNull();
  });

  it.each([
    ['load', () => service.load()],
    ['connect', () => service.connect({} as ConnectChargeIntegrationRequest)],
    ['disconnect', () => service.disconnect()],
  ])('%s: a resposta que chega depois da troca não escreve na empresa nova', (_, call) => {
    (call() as Observable<unknown>).subscribe();
    const late = http.expectOne(isCharge);
    switchCompany();
    expect(service.loading()).toBe(false);
    expect(service.saving()).toBe(false);
    late.flush(CONNECTED);
    expect(service.status()).toBeNull();
  });

  it('a falha atrasada não vira erro da empresa nova, nem apaga o carregando dela', () => {
    service.load().subscribe({ error: () => undefined });
    const late = http.expectOne(isCharge);
    switchCompany();
    service.load().subscribe();
    const current = http.expectOne(isCharge);
    late.flush(null, { status: 500, statusText: 'x' });
    expect(service.error()).toBeNull();
    expect(service.loading()).toBe(true);
    current.flush(CONNECTED);
    expect(service.status()).toMatchObject(CONNECTED);
    expect(service.loading()).toBe(false);
  });
});
