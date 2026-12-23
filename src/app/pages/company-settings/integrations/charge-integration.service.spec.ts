import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { TenantResetRegistry } from '../../../services/tenant-reset.registry';
import { ChargeIntegrationService } from './charge-integration.service';

describe('ChargeIntegrationService', () => {
  it('o estado da integração de uma empresa não aparece na seguinte', () => {
    const get = vi.fn(() => of({ connected: true, provider: 'asaas' }));
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get } }] });
    const service = TestBed.inject(ChargeIntegrationService);
    service.load().subscribe();
    expect(service.status()).not.toBeNull();

    TestBed.inject(TenantResetRegistry).run();

    expect(service.status()).toBeNull();
  });
});
