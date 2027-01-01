import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { EMPTY, Observable, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanyContactGate } from '../../../services/company-contact-gate.service';
import { DriverService } from '../../../services/driver.service';
import { signInOwner } from '../../../services/staff-access.testing';
import { VehiclesService } from '../../../services/vehicles.service';
import { CreateRentalRequest } from '../../../types/rental.types';
import { AsaasIntegrationService } from '../../company-settings/integrations/asaas-integration.service';
import { ContractTemplateService } from '../../company-settings/contract-template/contract-template-service';
import { RentalForm } from '../rental-form';
import { RentalService } from '../rental.service';
import { RentalCreateRaw, buildCreateBody } from './wizard-payload';

/**
 * Paridade: para as mesmas entradas, `buildCreateBody` (o corpo do Novo aluguel em uma página)
 * é igual ao corpo que o formulário de hoje manda no `create`.
 */
describe('buildCreateBody — paridade do corpo com o formulário de hoje', () => {
  const RAW: RentalCreateRaw = {
    vehicleId: 'veh-1',
    driverId: 'drv-1',
    startDate: '2026-11-16',
    endDate: '2027-02-07',
    billingFrequency: 'WEEKLY',
    periodRateReais: '750,00',
    caucaoReais: '1.500,00',
    caucaoPaid: false,
    automaticCharge: true,
    notes: '  Observação interna  ',
    initialKm: 45_820,
    pickupDate: '2026-11-18T14:30',
    firstPaymentDate: '2026-11-20',
    lateInterestPercent: '1,50',
    lateFineType: 'PERCENT',
    lateFineValueInput: 2,
    franchiseKm: 150,
    extraKmPriceReais: '0,50',
    returnFuelPolicy: 'Tanque cheio',
    useContractTemplate: false,
  };

  interface FormLike {
    form: { patchValue(value: Partial<RentalCreateRaw>): void };
    submit(): void;
    confirmCharges(): void;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-13T12:00:00-03:00'));
    sessionStorage.clear();
    signInOwner();
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  /** O corpo que o `RentalForm` manda de verdade, com as mesmas entradas. */
  function formBody(raw: RentalCreateRaw): CreateRentalRequest {
    const create = vi.fn((_body: CreateRentalRequest) => of({ id: 'novo', chargeSync: null }));
    const template: Observable<unknown> = raw.useContractTemplate ? of({}) : EMPTY;
    const page = (content: unknown[]) => of({ content, page: 0, size: 500, total: content.length });
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: () => null }, queryParamMap: { get: () => null } },
          },
        },
        {
          provide: VehiclesService,
          useValue: {
            list: () => page([{ id: 'veh-1', plate: 'RSL4B21', brand: 'Hyundai', model: 'HB20' }]),
          },
        },
        {
          provide: DriverService,
          useValue: { list: () => page([{ id: 'drv-1', name: 'Carlos Mendes', status: 'ACTIVE' }]) },
        },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        {
          provide: RentalService,
          useValue: {
            getById: () => EMPTY,
            preflight: () => of({ ok: true, issues: [], warnings: [], limits: null }),
            chargePreview: () =>
              of({
                automaticCharge: true,
                willCreateInGateway: true,
                charges: [],
                totalCents: 0,
                gatewayCount: 0,
                localCount: 0,
                firstDueDate: null,
                blocker: null,
              }),
            create,
            update: vi.fn(),
          },
        },
        {
          provide: AsaasIntegrationService,
          useValue: { status: signal({ connected: true }), load: () => of(null) },
        },
        { provide: ContractTemplateService, useValue: { get: () => template } },
      ],
    });
    const fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();
    const form = fixture.componentInstance as unknown as FormLike;
    const { useContractTemplate: _fromTheServer, ...typed } = raw;
    form.form.patchValue(typed);
    fixture.detectChanges();
    form.submit();
    if (raw.automaticCharge) form.confirmCharges();
    expect(create).toHaveBeenCalledTimes(1);
    return create.mock.calls[0][0];
  }

  it.each<[string, Partial<RentalCreateRaw>]>([
    [
      'multa FIXED, diário',
      { lateFineType: 'FIXED', lateFineValueInput: '50,00', billingFrequency: 'DAILY', endDate: '2026-12-16' },
    ],
    ['mensal, caução já recebida', { billingFrequency: 'MONTHLY', caucaoPaid: true }],
  ])('%s: corpos idênticos', (_label, extra) => {
    const raw = { ...RAW, ...extra };
    expect(buildCreateBody(raw, null)).toEqual(formBody(raw));
  });

  it('contrato pelo modelo (modelo configurado): contractSource AUTO nos dois', () => {
    const raw = { ...RAW, automaticCharge: false, useContractTemplate: true };
    const body = formBody(raw);
    expect(body.contractSource).toBe('AUTO');
    expect(buildCreateBody(raw, null)).toEqual(body);
  });

  it.each([false, true])('automaticCharge=%s: corpos idênticos', (automaticCharge) => {
    const raw = { ...RAW, automaticCharge };
    const body = buildCreateBody(raw, null);
    expect(body).toEqual(formBody(raw));
    expect(body).toMatchObject({
      pickupDate: '2026-11-18T14:30',
      initialKm: 45_820,
      lateInterestPercentPerMonth: 1.5,
      lateFineValue: 200,
      extraKmPrice: 50,
      franchiseKm: 150,
      contractSource: 'MANUAL',
      notes: 'Observação interna',
    });
  });
});
