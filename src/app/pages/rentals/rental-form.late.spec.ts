import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { EMPTY, Subject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanyContactGate } from '../../services/company-contact-gate.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import { LOOKS, lookProviders } from '../../services/ui-next.testing';
import { VehiclesService } from '../../services/vehicles.service';
import { AsaasIntegrationService } from '../company-settings/integrations/asaas-integration.service';
import { ContractTemplateService } from '../company-settings/contract-template/contract-template-service';
import { RentalForm } from './rental-form';
import { RentalFormNext } from './rental-form-next/rental-form-next';
import { RentalService } from './rental.service';

/** A pessoa saiu da edição (ou trocou de empresa) com o salvar em voo: a resposta não é de ninguém. */
describe('RentalForm: a resposta do salvar chega depois', () => {
  let fixture: ComponentFixture<RentalForm>;
  let saved: Subject<{ id: string }>;
  let navigate: ReturnType<typeof vi.fn>;
  let success: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    sessionStorage.clear();
    sessionStorage.setItem('selectedCompanyId', 'empresa-a');
    saved = new Subject();
    TestBed.configureTestingModule({
      imports: [RentalForm],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'r-1' }) } } },
        { provide: VehiclesService, useValue: { list: () => of({ content: [{ id: 'veh-1', plate: 'TST0K20', brand: 'Renault', model: 'Logan' }] }) } },
        { provide: DriverService, useValue: { list: () => of({ content: [{ id: 'drv-1', name: 'Joana Amostra', status: 'ACTIVE' }] }) } },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => EMPTY } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
        {
          provide: RentalService,
          useValue: {
            preflight: () => EMPTY,
            update: () => saved,
            getById: () =>
              of({
                id: 'r-1', vehicleId: 'veh-1', driverId: 'drv-1', status: 'RESERVED', startDate: '2026-12-23', endDate: '2027-01-20',
                periodRate: 60_000, totalAmount: 240_000, caucaoAmount: 0, billingFrequency: 'WEEKLY', initialKm: 100,
                pickupDate: '2026-12-23T09:00:00', firstPaymentDate: '2026-12-23', lateFineType: 'PERCENT', lateFineValue: 200, charges: [],
              }),
          },
        },
      ],
    });
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.inject(Router).navigate = navigate as unknown as Router['navigate'];
    success = vi.spyOn(TestBed.inject(NotificationService), 'success');
    fixture = TestBed.createComponent(RentalForm);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    (fixture.componentInstance as unknown as { submit(): void }).submit();
  });

  it('na tela, avisa e volta ao aluguel', () => {
    saved.next({ id: 'r-1' });
    expect(success).toHaveBeenCalledWith('Alterações salvas.');
    expect(navigate).toHaveBeenCalledWith(['/alugueis', 'r-1']);
  });

  it('quem já saiu da tela não é levado de volta ao aluguel', () => {
    fixture.destroy();
    saved.next({ id: 'r-1' });
    expect(navigate).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
  });

  it('quem trocou de empresa não recebe o aluguel da outra', () => {
    sessionStorage.setItem('selectedCompanyId', 'empresa-b');
    saved.next({ id: 'r-1' });
    expect(navigate).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
  });
});

/** O aluguel criado chega depois de uma troca de empresa: o rascunho que some é o de quem enviou. */
describe.each(LOOKS)('RentalForm: o rascunho e a troca de empresa ($look)', ({ next }) => {
  const draft = (company: string) => sessionStorage.getItem(`rentalDraft:pessoa:${company}`);

  it('a resposta de uma empresa não apaga o rascunho da outra', () => {
    sessionStorage.clear();
    sessionStorage.setItem('id', 'pessoa');
    sessionStorage.setItem('selectedCompanyId', 'empresa-a');
    for (const company of ['empresa-a', 'empresa-b']) sessionStorage.setItem(`rentalDraft:pessoa:${company}`, '{}');
    const created = new Subject<{ id: string }>();
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next),
        provideRouter([{ path: '**', children: [] }]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
        { provide: VehiclesService, useValue: { list: () => EMPTY } },
        { provide: DriverService, useValue: { list: () => EMPTY } },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true) } },
        { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => EMPTY } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
        { provide: RentalService, useValue: { preflight: () => EMPTY, create: () => created } },
      ],
    });
    const form = TestBed.createComponent<RentalForm>(next ? RentalFormNext : RentalForm).componentInstance;
    (form as unknown as { createRental(body: object): void }).createRental({});
    sessionStorage.setItem('selectedCompanyId', 'empresa-b');
    created.next({ id: 'r-9' });
    expect(draft('empresa-b')).toBe('{}');
    expect(draft('empresa-a')).toBeNull();
  });
});
