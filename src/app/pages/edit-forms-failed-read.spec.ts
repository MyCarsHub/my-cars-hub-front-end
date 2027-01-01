import { Type } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { provideUiNextOn } from '../services/ui-next.testing';
import { DriverForm } from './drivers/driver-form';
import { ExpenseForm } from './expenses/expense-form';
import { FineForm } from './fines/fine-form';
import { IncidentForm } from './incidents/incident-form';
import { InsuranceForm } from './insurances/insurance-form';
import { MaintenanceForm } from './maintenances/maintenance-form';
import { OwnerForm } from './owners/owner-form';
import { RentalForm } from './rentals/rental-form';
import { VehicleForm } from './vehicles/vehicle-form';

const ID = 'rec-1';

interface EditForm {
  name: string;
  component: Type<unknown>;
  /** Fim da URL da leitura do registro. */
  url: string;
  back: string[];
  /** O mínimo que a leitura devolve para o formulário abrir. */
  record: unknown;
}

const FORMS: EditForm[] = [
  {
    name: 'veículo', component: VehicleForm, url: `/vehicles/${ID}`, back: ['/veiculos', ID],
    record: { id: ID, plate: 'ABC1D23', type: 'CAR', brand: 'Fiat', model: 'Mobi', yearManufacture: 2022, yearModel: 2022, purchasePrice: 5_000_000 },
  },
  {
    name: 'proprietário', component: OwnerForm, url: `/owners/${ID}`, back: ['/proprietarios', ID],
    record: { owner: { id: ID, fullName: 'Dono Exemplo' }, vehicles: [] },
  },
  {
    name: 'motorista', component: DriverForm, url: `/drivers/${ID}`, back: ['/motoristas', ID],
    record: { id: ID, name: 'Motorista Exemplo', document: { type: 'CPF', value: '52998224725' }, contact: { email: 'm@exemplo.com', phone: '11900000000' }, status: 'ACTIVE' },
  },
  {
    name: 'aluguel', component: RentalForm, url: `/rentals/${ID}`, back: ['/alugueis', ID],
    record: { id: ID, vehicleId: 'v1', driverId: 'd1', startDate: '2026-12-01', endDate: '2026-12-31', periodRate: 10_000, caucaoAmount: 0, status: 'RESERVED', charges: [] },
  },
  {
    name: 'manutenção', component: MaintenanceForm, url: `/maintenances/${ID}`, back: ['/manutencoes', ID],
    record: { id: ID, vehicleId: 'v1', type: 'PREVENTIVE', description: 'Óleo', serviceDate: '2026-12-01', status: 'DONE', items: [], labourCostCents: 0, discountCents: 0, surchargeCents: 0 },
  },
  {
    name: 'multa', component: FineForm, url: `/fines/${ID}`, back: ['/multas', ID],
    record: { id: ID, vehicleId: 'v1', description: 'Velocidade', infractionDate: '2026-12-01T10:00:00', amountCents: 13_016, points: 4, severity: 'MEDIA', status: 'PENDING' },
  },
  {
    name: 'sinistro', component: IncidentForm, url: `/vehicle-incidents/${ID}`, back: ['/sinistros', ID],
    record: { id: ID, vehicleId: 'v1', incidentType: 'COLLISION', occurredAt: '2026-12-01T10:00:00', description: 'Batida', atFaultParty: 'UNKNOWN' },
  },
  {
    name: 'apólice', component: InsuranceForm, url: `/insurances/${ID}`, back: ['/seguros', ID],
    record: { id: ID, vehicleId: 'v1', insurer: 'Seguradora Exemplo', policyNumber: '1', coverageType: 'COMPREHENSIVE', premiumAmount: 100_000, deductibleAmount: null, startDate: '2026-01-01', endDate: '2026-12-31', status: 'ACTIVE' },
  },
  {
    name: 'gasto', component: ExpenseForm, url: `/expenses/${ID}`, back: ['/gastos', ID],
    record: { id: ID, category: 'FUEL', amountCents: 10_000, expenseDate: '2026-12-01', vehicleId: null, description: 'Combustível' },
  },
];

/**
 * FIX-0983: o PUT destas telas troca o registro inteiro. Se a leitura falha, um formulário em
 * branco com "Salvar" apagaria tudo o que a pessoa não redigitasse.
 */
describe.each(FORMS)('Editar $name quando a leitura falha', ({ component, url, back, record }) => {
  beforeEach(() => TestBed.resetTestingModule());

  function open() {
    TestBed.configureTestingModule({
      providers: [
        provideUiNextOn(),
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ id: ID }), queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    const read = () => http.expectOne((r) => r.method === 'GET' && r.url.endsWith(url));
    const fail = () => {
      read().flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
    };
    const click = (selector: string) => {
      const button = el.querySelector<HTMLElement>(selector);
      if (!button) throw new Error(`${selector} não está na tela`);
      button.click();
      fixture.detectChanges();
    };
    return { fixture, el, read, fail, click, navigate };
  }

  it('enquanto lê, na primeira vez e no "Tentar de novo", não há formulário para salvar', () => {
    const { el, fail, click } = open();
    const reading = () =>
      el.querySelector('[aria-busy="true"]') !== null || /Carregando/.test(el.textContent ?? '');
    expect(el.querySelector('form')).toBeNull();
    expect(reading()).toBe(true);
    fail();
    expect(reading()).toBe(false);
    click('[data-load-retry]');
    expect(el.querySelector('form')).toBeNull();
    expect(reading()).toBe(true);
  });

  it('mostra o motivo e as saídas, nunca o formulário', () => {
    const { el, fail, click, navigate } = open();
    fail();
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('app-load-failed [role=alert]')?.textContent?.trim()).toBeTruthy();
    click('[data-load-back]');
    expect(navigate).toHaveBeenCalledWith(back);
  });

  it('"Tentar de novo" lê outra vez: falha de novo sem formulário, e abre quando a leitura volta', () => {
    const { fixture, el, read, fail, click } = open();
    fail();
    click('[data-load-retry]');
    expect(el.querySelector('app-load-failed')).toBeNull();
    fail();
    expect(el.querySelector('form')).toBeNull();
    click('[data-load-retry]');
    read().flush(record as object);
    fixture.detectChanges();
    expect(el.querySelector('app-load-failed')).toBeNull();
    expect(el.querySelector('form')).not.toBeNull();
  });
});
