import { Type } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import type { SavedMoment } from '../components/core/result-sheet/saved-moment';
import { DriverService } from '../services/driver.service';
import { FinesService } from '../services/fines.service';
import { MaintenancesService } from '../services/maintenances.service';
import { NotificationService } from '../services/notification.service';
import { OwnersService } from '../services/owners.service';
import { LOOKS, lookProviders } from '../services/ui-next.testing';
import { VehicleIncidentsService } from '../services/vehicle-incidents.service';
import { VehiclesService } from '../services/vehicles.service';
import type { DriverResponse } from '../types/driver.types';
import type { Fine } from '../types/fine.types';
import type { Maintenance } from '../types/maintenance.types';
import type { Owner } from '../types/owner.types';
import type { Vehicle } from '../types/vehicle.types';
import type { VehicleIncident } from '../types/vehicle-incident.types';
import type { DriverDashboardData } from './driver-finance/driver-finance.types';
import { income } from './driver-finance/driver-finance.testing';
import { goalReached, reachedGoal } from './driver-finance/ledger-moment';
import { driverSaved } from './drivers/driver-form/driver-moment';
import { FineForm } from './fines/fine-form';
import { finePaid, fineSaved } from './fines/fine-moment';
import { IncidentForm } from './incidents/incident-form';
import { incidentSaved } from './incidents/incident-moment';
import { MaintenanceForm } from './maintenances/maintenance-form';
import { maintenanceSaved } from './maintenances/maintenance-moment';
import { OwnerForm } from './owners/owner-form';
import { ownerSaved } from './owners/owner-moment';
import { extraNotices, vehicleSaved } from './vehicles/vehicle-moment';

const FINE = {
  id: 'x1', vehicleId: 'v1', description: 'Avançar o sinal', infractionDate: '2026-11-11T14:30:00', amountCents: 99900,
  dueDate: '2027-01-10', status: 'PENDING', paidDate: null, paidBy: 'COMPANY',
  rental: { id: 'r1', driverId: 'd1', status: 'ACTIVE', startDate: '2026-10-10', endDate: '2027-01-16' },
} as Fine;
const OWNER = {
  id: 'x1', fullName: 'HELENA EXEMPLO', feeType: 'PERCENT', feeValue: 1500, payoutFrequency: 'WEEKLY', vehicleCount: 0, complete: true,
} as Owner;
const MAINTENANCE = {
  id: 'x1', vehicleId: 'v1', type: 'OIL', description: 'Troca de óleo do servidor', serviceDate: '2027-01-05', status: 'SCHEDULED', costCents: 99900,
  provider: null, nextServiceDate: null, nextServiceHodometer: 50000,
} as Maintenance;
const INCIDENT = {
  id: 'x1', incidentTypeLabel: 'Colisão', occurredAt: '2026-12-01T09:30:00', location: 'Garagem', estimatedCostCents: 99900, vehicleTakenOutOfService: false,
} as VehicleIncident;

const CAR = { type: 'CAR', brand: 'FIAT', model: 'ARGO' } as Vehicle;

const words = (m: SavedMoment) => [m.lead, m.title, ...m.steps.flatMap((s) => [s.title, s.detail ?? ''])].join(' | ').replace(/\u00a0/g, ' ');

describe('o que cada "deu certo" conta', () => {
  it('multa cadastrada: valor, vencimento e o aluguel que o servidor ligou', () => {
    expect(words(fineSaved(FINE, CAR))).toBe(
      'Multa salva | R$ 999,00 | Avançar o sinal | Infração de 11/11/2026 | Vencimento em 10/01/2027 |  | Ligada ao aluguel | 10/10 a 16/01',
    );
    expect(words(fineSaved({ ...FINE, dueDate: null, rental: null }, null))).toBe('Multa salva | R$ 999,00 | Avançar o sinal | Infração de 11/11/2026');
  });

  it('multa paga: a despesa só quando a locadora paga, e a cobrança do motorista só quando existe', () => {
    const paid = { ...FINE, status: 'PAID', paidDate: '2026-12-21' } as Fine;
    expect(words(finePaid(paid, { car: CAR, driverName: null, canMessage: false }))).toBe(
      'Multa paga | R$ 999,00 | Paga em 21/12/2026 | Vencimento era 10/01 | Entrou nas despesas do Fiat Argo | R$ 999,00 em dezembro de 2026',
    );
    const unknown = { car: null, driverName: null, canMessage: false };
    expect(finePaid(paid, unknown).actionLabel).toBe('Voltar para Multas');
    expect(finePaid(paid, { ...unknown, canMessage: true }).actionLabel).toBe('Avisar motorista');
    const charge = { id: 'c', status: 'PENDING', amountCents: 5000, dueDate: '2026-12-27' };
    const driver = words(finePaid({ ...paid, paidBy: 'DRIVER', driverCharge: charge }, { car: CAR, driverName: 'BEATRIZ EXEMPLO', canMessage: true }));
    expect(driver).not.toContain('despesas');
    expect(driver).toContain('A cobrança de Beatriz continua | R$ 50,00, vencimento 27/12');
    expect(words(finePaid({ ...paid, driverCharge: { ...charge, status: 'PAID' } }, unknown))).toContain('O motorista já pagou a cobrança');
    expect(words(finePaid({ ...paid, driverCharge: { ...charge, status: 'CANCELED' } }, unknown))).not.toContain('cobrança');
  });

  it('manutenção: a data na situação dela, o custo do servidor e a próxima', () => {
    expect(words(maintenanceSaved(MAINTENANCE, CAR))).toBe(
      'Manutenção salva | Troca de óleo do servidor | Agendada para 05/01/2027 |  | R$ 999,00 | Custo total | Próxima revisão | Aos 50.000 km',
    );
  });

  it('sinistro: avisa quando o veículo não foi parado, só se a pessoa pediu', () => {
    expect(words(incidentSaved(INCIDENT, true, CAR))).toContain('O veículo não foi parado');
    expect(words(incidentSaved(INCIDENT, false, CAR))).not.toContain('parado');
    expect(words(incidentSaved({ ...INCIDENT, vehicleTakenOutOfService: true }, true, null))).toContain('O veículo saiu de circulação');
  });

  it('proprietário e motorista', () => {
    expect(words(ownerSaved(OWNER))).toBe(
      'Proprietário cadastrado | Helena Exemplo | 15% do aluguel | Taxa da locadora | Repasse semanal |  | Nenhum carro ligado ainda | Escolha o proprietário no cadastro do veículo',
    );
    const driver = { id: 'd', name: 'ANA EXEMPLO', licenseExpiry: null, registrationStatus: 'PENDING_ONBOARDING' } as DriverResponse;
    const facts = { invite: 'sent', email: 'ana@exemplo.test', sentDocuments: false, hasLink: true } as const;
    expect(words(driverSaved(driver, facts))).toBe(
      'Motorista cadastrado | Ana Exemplo | Convite enviado | ana@exemplo.test | Falta completar o cadastro | CNH e endereço, antes do aluguel',
    );
    expect(driverSaved(driver, facts).secondaryLabel).toBe('Mandar o link do convite');
  });

  it('veículo: o que foi salvo junto vira uma linha só, e o aviso de hoje continua um por parte', () => {
    const car = { id: 'v', plate: 'TST0A10', brand: 'FIAT', model: 'ARGO', type: 'CAR', status: 'AVAILABLE', missingDetranData: true } as Vehicle;
    const extras = { financing: true, insurance: false, documents: 2, photo: true };
    expect(words(vehicleSaved(car, extras))).toBe(
      'Veículo cadastrado | Fiat Argo | TST-0A10 | Disponível | Salvo junto | Financiamento, 2 documentos, foto | Faltam dados do documento | Pedidos ao alugar ou consultar multas',
    );
    expect(extraNotices(extras)).toEqual([
      'Financiamento adicionado ao veículo.', '2 documentos anexados ao veículo.', 'Foto do veículo salva.',
    ]);
  });

  it('meta do dia: só o ganho que fez o dia passar dela, com os números do servidor', () => {
    const item = income({ date: '2026-12-24', amount: 10000 });
    const day = (incomeCents: number, goal: unknown = { dailyGoal: 30000 }) =>
      ({
        today: { date: '2026-12-24', incomeCents, profitCents: 21000 },
        goals: { goal, today: { incomeCents, goalCents: 30000, percent: 103, reached: incomeCents >= 30000 } },
      }) as unknown as DriverDashboardData;
    expect(reachedGoal(item, day(31000))).toBe(true);
    expect(reachedGoal(item, day(29000))).toBe(false);
    expect(reachedGoal(item, day(41000))).toBe(false);
    expect(reachedGoal(item, day(31000, null))).toBe(false);
    expect(reachedGoal({ ...item, date: '2026-12-23' }, day(31000))).toBe(false);
    expect(words(goalReached(day(31000)))).toBe(
      'Meta do dia batida | R$ 310,00 | A meta era R$ 300,00 | Você fez 103% dela | Você fica com R$ 210,00 | Depois dos custos de hoje',
    );
  });

  it('o retrato é do registro: o carro com foto ou desenho, ou as iniciais da pessoa', () => {
    expect(fineSaved(FINE, CAR).vehicle).toBe(CAR);
    expect(fineSaved(FINE, { type: 'MOTORCYCLE' }).car).toBe(false);
    expect(ownerSaved(OWNER).person).toBe('HELENA EXEMPLO');
  });
});

interface Page {
  form: { patchValue(v: Record<string, unknown>): void };
  submit(): void;
  saving(): boolean;
}
const FORMS: { name: string; form: Type<unknown>; service: unknown; answer: { id: string }; values: Record<string, unknown>; url: string; says: string }[] = [
  { name: 'multa', form: FineForm, service: FinesService, answer: FINE, url: '/multas', says: 'R$ 999,00',
    values: { vehicleId: 'v1', description: 'Digitado', infractionDate: '2026-11-11T14:30', amountReais: '1,00' } },
  { name: 'proprietário', form: OwnerForm, service: OwnersService, answer: OWNER, url: '/proprietarios', says: 'Helena Exemplo',
    values: { fullName: 'Digitado', cpf: '529.982.247-25', phone: '(11) 98412-3377', pixKey: 'x@exemplo.test', fee: '10', consent: true } },
  { name: 'manutenção', form: MaintenanceForm, service: MaintenancesService, answer: MAINTENANCE, url: '/manutencoes', says: 'Troca de óleo do servidor',
    values: { vehicleId: 'v1', type: 'OIL', description: 'Digitado', serviceDate: '2027-01-05', status: 'SCHEDULED', labourReais: '10,00' } },
  { name: 'sinistro', form: IncidentForm, service: VehicleIncidentsService, answer: INCIDENT, url: '/sinistros', says: 'Colisão',
    values: { vehicleId: 'v1', incidentType: 'THEFT', occurredAt: '2026-12-01T09:30', description: 'Digitado' } },
];

describe.each(LOOKS)('o fim de cada cadastro ($look)', ({ next }) => {
  const page = of({ content: [], total: 0, page: 0, size: 500 });
  function mount(at: (typeof FORMS)[number], reply: Observable<unknown>) {
    const create = vi.fn(() => reply);
    const toasts = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
    const list = { list: () => page, getOne: () => NEVER };
    TestBed.configureTestingModule({
      providers: [
        ...lookProviders(next), provideRouter([]), provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) }, paramMap: NEVER } },
        { provide: VehiclesService, useValue: list },
        { provide: DriverService, useValue: list },
        { provide: NotificationService, useValue: toasts },
        { provide: at.service, useValue: { create, rentalSuggestion: () => NEVER, list: () => page } },
      ],
    });
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockReturnValue(new Promise(() => undefined));
    const fixture = TestBed.createComponent(at.form);
    fixture.detectChanges();
    const form = fixture.componentInstance as Page;
    form.form.patchValue(at.values);
    form.submit();
    TestBed.tick();
    return { create, toasts, go, form, sheet: () => document.querySelector<HTMLElement>('app-saved-moment') };
  }

  it.each(FORMS)('$name: conta a resposta do servidor e só salva uma vez', (at) => {
    const { create, toasts, go, form, sheet } = mount(at, of(at.answer));
    expect(create).toHaveBeenCalledTimes(1);
    if (!next) {
      expect(sheet()).toBeNull();
      expect(toasts.success).toHaveBeenCalledTimes(1);
      expect(go).toHaveBeenCalledWith([at.url, 'x1']);
      return;
    }
    expect(sheet()!.textContent!.replace(/\u00a0/g, ' ')).toContain(at.says);
    expect(sheet()!.textContent).not.toContain('Digitado');
    expect(toasts.success).not.toHaveBeenCalled();
    expect(toasts.warning).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
    form.submit();
    expect(create).toHaveBeenCalledTimes(1);
    [...sheet()!.querySelectorAll('button')].find((b) => /^Ver /.test(b.textContent!.trim()))!.click();
    expect(go).toHaveBeenCalledWith([at.url, 'x1'], undefined);
  });

  it.each(FORMS)('$name: resposta perdida nunca mostra "deu certo"', (at) => {
    const { create, toasts, form, sheet } = mount(at, throwError(() => new HttpErrorResponse({ status: 0 })));
    expect(create).toHaveBeenCalledTimes(1);
    expect(sheet()).toBeNull();
    expect(toasts.success).not.toHaveBeenCalled();
    expect(form.saving()).toBe(false);
  });
});
