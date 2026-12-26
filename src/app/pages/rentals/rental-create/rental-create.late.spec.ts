import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { EMPTY, Observable, Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanyContactGate } from '../../../services/company-contact-gate.service';
import { DriverService } from '../../../services/driver.service';
import { NotificationService } from '../../../services/notification.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { AsaasIntegrationService } from '../../company-settings/integrations/asaas-integration.service';
import { ContractTemplateService } from '../../company-settings/contract-template/contract-template-service';
import { RentalService } from '../rental.service';
import { CREATE_DRAFT_PREFIX } from './create-draft';
import { RentalCreate } from './rental-create';
import { signInOwner } from '../../../services/staff-access.testing';

/**
 * A tela já saiu (voltar do navegador, troca de empresa, sair da conta) e uma resposta chega depois:
 * nada mais é enviado, ninguém é levado para outra tela e só o rascunho DESTE aluguel some.
 */
const PREVIEW = {
  automaticCharge: false, willCreateInGateway: false, totalCents: 60_000, gatewayCount: 0, localCount: 1,
  firstDueDate: '2026-11-24', blocker: null,
  charges: [{ kind: 'RENTAL_PERIOD', index: 0, dueDate: '2026-11-24', amountCents: 60_000, destination: 'LOCAL', instalmentIndex: 1, instalmentCount: 1 }],
};
const DRAFT_A = `${CREATE_DRAFT_PREFIX}:user:empresa-a`;
const DRAFT_B = `${CREATE_DRAFT_PREFIX}:user:empresa-b`;

interface Page {
  form: { patchValue(v: unknown): void };
  create(): void;
  confirmCreate(): void;
}

describe('RentalCreate: respostas que chegam depois de a tela sair', () => {
  let fixture: ComponentFixture<RentalCreate>;
  let gate: Subject<boolean>;
  let prompt: Subject<boolean>;
  let created: Subject<{ id: string; chargeSync: { failed: number } | null }>;
  let preflightAnswer: () => Observable<unknown>;
  const rentals = {
    readiness: vi.fn(() => of({ missing: [] })),
    preflight: vi.fn(() => preflightAnswer()),
    chargePreview: vi.fn(() => of(PREVIEW)),
    create: vi.fn(() => created),
  };
  const page = (): Page => fixture.componentInstance as unknown as Page;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T12:00:00-03:00'));
    vi.clearAllMocks();
    sessionStorage.clear();
    signInOwner();
    sessionStorage.setItem('id', 'user');
    sessionStorage.setItem('selectedCompanyId', 'empresa-a');
    gate = new Subject();
    prompt = new Subject();
    created = new Subject();
    preflightAnswer = () => of({ ok: true, issues: [], warnings: [], limits: null });
    TestBed.configureTestingModule({
      imports: [RentalCreate],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: VehiclesService, useValue: { list: () => of({ content: [{ id: 'veh-1', plate: 'TST0K20', brand: 'Renault', model: 'Logan', sold: false }] }), getOne: () => EMPTY } },
        { provide: DriverService, useValue: { list: () => of({ content: [{ id: 'drv-1', name: 'Joana Amostra', status: 'ACTIVE' }] }) } },
        { provide: RentalService, useValue: rentals },
        { provide: AsaasIntegrationService, useValue: { status: signal(null), load: () => of(null) } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
        {
          provide: CompanyContactGate,
          useValue: { ensureComplete: () => gate, promptAfterServerRefusal: () => prompt, readiness: () => of({ complete: true, missing: [], fillPath: '' }) },
        },
      ],
    });
    fixture = TestBed.createComponent(RentalCreate);
    await settle();
    page().form.patchValue({
      driverId: 'drv-1', vehicleId: 'veh-1', startDate: '2026-11-24', endDate: '2026-12-01', caucaoReais: '0,00',
      periodRateReais: '600,00', lateFineValue: '2', initialKm: '100',
    });
    await settle();
  });
  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  /** O que a troca de empresa faz: a chave nova na sessão e a tela destruída. */
  function switchCompany(): void {
    sessionStorage.setItem('selectedCompanyId', 'empresa-b');
    sessionStorage.setItem(DRAFT_B, 'rascunho da outra empresa');
    fixture.destroy();
  }

  it('criado depois da saída: não leva ninguém ao aluguel e só apaga o rascunho dele', async () => {
    const goes = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page().create();
    await settle();
    page().confirmCreate();
    gate.next(true);
    expect(rentals.create).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(DRAFT_A)).not.toBeNull();
    switchCompany();
    created.next({ id: 'novo', chargeSync: null });
    expect(goes).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(DRAFT_A)).toBeNull();
    expect(sessionStorage.getItem(DRAFT_B)).toBe('rascunho da outra empresa');
  });

  it('os dados da locadora ficam completos depois da saída: nada é criado', async () => {
    page().create();
    await settle();
    page().confirmCreate();
    switchCompany();
    gate.next(true);
    expect(rentals.create).not.toHaveBeenCalled();
  });

  it('o servidor recusa por contato depois da saída: não pergunta e não manda de novo', async () => {
    page().create();
    await settle();
    page().confirmCreate();
    gate.next(true);
    switchCompany();
    created.error(new HttpErrorResponse({ status: 400, error: { code: 'COMPANY_CONTACT_INCOMPLETE' } }));
    expect(prompt.observed).toBe(false);
    expect(rentals.create).toHaveBeenCalledTimes(1);
  });

  it('a conferência responde depois da saída: a prévia não é pedida', async () => {
    const answer = new Subject<unknown>();
    preflightAnswer = () => answer;
    page().create();
    await settle();
    switchCompany();
    answer.next({ ok: true, issues: [], warnings: [], limits: null });
    expect(rentals.chargePreview).not.toHaveBeenCalled();
  });

  it.each([
    { quando: 'na mesma empresa, avisa', troca: false, failed: 0, avisos: ['Aluguel criado.'] },
    { quando: 'com cobrança que não saiu, avisa isso também', troca: false, failed: 2, avisos: ['Aluguel criado. 2 cobranças não saíram: abra o aluguel para tentar de novo.'] },
    { quando: 'em outra empresa, fica calado', troca: true, failed: 0, avisos: [] },
  ])('criado depois da saída, $quando', async ({ troca, failed, avisos }) => {
    page().create();
    await settle();
    page().confirmCreate();
    gate.next(true);
    if (troca) switchCompany();
    else fixture.destroy();
    created.next({ id: 'novo', chargeSync: failed ? { failed } : null });
    expect(TestBed.inject(NotificationService).notifications().map((n) => n.message)).toEqual(avisos);
  });
});
