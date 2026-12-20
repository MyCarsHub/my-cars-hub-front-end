import { Component, Type, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerReimbursementsService } from '../../../services/owner-reimbursements.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { FinancingsList } from '../../financings/financings-list';
import { FinesList } from '../../fines/fines-list';
import { InsurancesList } from '../../insurances/insurances-list';
import { MaintenancesList } from '../../maintenances/maintenances-list';
import { GerenciaFinancings } from './gerencia-financings';
import { GerenciaFines } from './gerencia-fines';
import { GerenciaInsurances } from './gerencia-insurances';
import { GerenciaMaintenances } from './gerencia-maintenances';
import { GerenciaReimbursements } from './gerencia-reimbursements';

/** As listas da frota ficam fora: aqui só importa a volta de cada sub-página. */
@Component({ selector: 'app-maintenances-list', template: '' })
class MaintenancesStub {
  readonly vehicleIdPrefilter = input<string | undefined>(undefined);
}
@Component({ selector: 'app-financings-list', template: '' })
class FinancingsStub {
  readonly vehicleIdPrefilter = input<string | undefined>(undefined);
}
@Component({ selector: 'app-insurances-list', template: '' })
class InsurancesStub {
  readonly vehicleIdPrefilter = input<string | undefined>(undefined);
}
@Component({ selector: 'app-fines-list', template: '' })
class FinesStub {
  readonly vehicleIdPrefilter = input<string | undefined>(undefined);
}

const wrappers: [string, Type<unknown>, Type<unknown> | null, Type<unknown> | null][] = [
  ['Manutenções', GerenciaMaintenances, MaintenancesList, MaintenancesStub],
  ['Financiamentos', GerenciaFinancings, FinancingsList, FinancingsStub],
  ['Seguros', GerenciaInsurances, InsurancesList, InsurancesStub],
  ['Multas (lista completa)', GerenciaFines, FinesList, FinesStub],
  ['Reembolsos', GerenciaReimbursements, null, null],
];

/** FEAT-0700, parte 4: toda sub-página do carro volta pelo nome dele, não por "Voltar à gerência". */
describe('sub-páginas da gerência: a volta leva o nome do carro', () => {
  it.each(wrappers)('%s', async (_name, page, list, stub) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [page],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ id: 'v1' }) },
            paramMap: of(convertToParamMap({ id: 'v1' })),
          },
        },
        {
          provide: VehiclesService,
          useValue: {
            getOne: () =>
              of({ id: 'v1', plate: 'ABC1D23', brand: 'FIAT', model: 'ARGO', ownerId: 'o1' }),
          },
        },
        { provide: OwnerReimbursementsService, useValue: { list: () => of([]) } },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: ApiErrorService, useValue: { claim: vi.fn(), messageFor: vi.fn() } },
      ],
    });
    if (list && stub) {
      TestBed.overrideComponent(page, { remove: { imports: [list] }, add: { imports: [stub] } });
    }
    const fixture = TestBed.createComponent(page);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const back = el.querySelector('app-back-link a');
    expect(back?.textContent?.replace(/\s+/g, ' ').trim()).toContain('Fiat Argo · ABC-1D23');
    expect(back?.getAttribute('href')).toBe('/veiculos/v1');
    expect(el.textContent).not.toContain('Voltar à gerência');
    expect(el.textContent).not.toContain('Voltar ao veículo');
  });
});
