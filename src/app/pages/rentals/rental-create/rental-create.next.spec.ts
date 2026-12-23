import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { EMPTY, NEVER, Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanyContactGate } from '../../../services/company-contact-gate.service';
import { DriverService } from '../../../services/driver.service';
import { NotificationService } from '../../../services/notification.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { lookProviders } from '../../../services/ui-next.testing';
import { AsaasIntegrationService } from '../../company-settings/integrations/asaas-integration.service';
import { ContractTemplateService } from '../../company-settings/contract-template/contract-template-service';
import { RentalService } from '../rental.service';
import { RentalCreate } from './rental-create';

/** O que só existe com a chave ligada: a barra de baixo, "Aluguel criado" e "A internet caiu". */
const PREVIEW = {
  automaticCharge: true, willCreateInGateway: true, totalCents: 60_000, gatewayCount: 1, localCount: 0,
  firstDueDate: '2026-11-24', blocker: null,
  charges: [{ kind: 'RENTAL_PERIOD', index: 0, dueDate: '2026-11-24', amountCents: 60_000, destination: 'ASAAS', instalmentIndex: 1, instalmentCount: 1 }],
};
const CARS = { content: [{ id: 'veh-1', plate: 'TST0K20', brand: 'Renault', model: 'Logan', sold: false, photoUrl: 'https://fotos.test/logan.jpg' }] };
const OFFLINE = () => throwError(() => new HttpErrorResponse({ status: 0 }));

interface Page {
  form: { patchValue(v: unknown): void; getRawValue(): { periodRateReais: string } };
  create(): void;
  confirmCreate(): void;
}

describe('RentalCreate no visual novo', () => {
  let fixture: ComponentFixture<RentalCreate>;
  let preflight: () => Observable<unknown>;
  let answer: () => Observable<unknown>;
  const vehicles = {
    list: vi.fn((_: unknown) => of(CARS)),
    getOne: () => EMPTY,
  };
  const rentals = {
    readiness: () => of({ missing: [] }),
    preflight: vi.fn(() => preflight()),
    chargePreview: vi.fn(() => of(PREVIEW)),
    create: vi.fn(() => answer()),
  };
  const page = (): Page => fixture.componentInstance as unknown as Page;
  const find = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
  const button = (text: string): HTMLButtonElement =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  async function open(next: boolean, fill = true): Promise<void> {
    TestBed.configureTestingModule({
      imports: [RentalCreate],
      providers: [
        ...lookProviders(next),
        provideRouter([{ path: '**', children: [] }]),
        { provide: VehiclesService, useValue: vehicles },
        { provide: DriverService, useValue: { list: () => of({ content: [{ id: 'drv-1', name: 'Joana Amostra', status: 'ACTIVE', licenseNumber: '1', licenseCategory: 'B', licenseExpiry: '2030-01-01' }] }) } },
        { provide: RentalService, useValue: rentals },
        { provide: AsaasIntegrationService, useValue: { status: signal({ connected: true }), load: () => of(null) } },
        { provide: ContractTemplateService, useValue: { get: () => EMPTY } },
        { provide: CompanyContactGate, useValue: { ensureComplete: () => of(true), readiness: () => of({ complete: true, missing: [], fillPath: '' }) } },
      ],
    });
    fixture = TestBed.createComponent(RentalCreate);
    await settle();
    if (!fill) return;
    page().form.patchValue({
      driverId: 'drv-1', vehicleId: 'veh-1', startDate: '2026-11-24', endDate: '2026-12-01', caucaoReais: '0,00',
      periodRateReais: '600,00', lateFineValue: '2', initialKm: '100', automaticCharge: true,
    });
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T12:00:00-03:00'));
    vi.clearAllMocks();
    vehicles.list.mockImplementation(() => of(CARS));
    sessionStorage.clear();
    preflight = () => of({ ok: true, issues: [], warnings: [], limits: null });
    answer = () => of({ id: 'ren-1', chargeSync: null });
  });
  afterEach(() => vi.useRealTimers());

  it('a foto do carro só é pedida com a chave ligada', async () => {
    await open(false, false);
    expect(vehicles.list.mock.calls.some(([p]) => 'includePhoto' in (p as object))).toBe(false);
    TestBed.resetTestingModule();
    vehicles.list.mockClear();
    await open(true, false);
    expect(vehicles.list.mock.calls[0][0]).toMatchObject({ size: 500, includePhoto: true });
  });

  it('com a lista a caminho o campo diz "Carregando…", nunca que não há veículo', async () => {
    vehicles.list.mockImplementation(() => NEVER as never);
    await open(true, false);
    expect(find('vehicle')?.textContent).toContain('Carregando…');
    expect(find('driver')?.textContent).not.toContain('Carregando…');
  });

  it('a barra diz o que falta e, com valor e datas, as semanas e o total', async () => {
    await open(true, false);
    expect(find('create-bar-missing')?.textContent).toContain('Falta');
    page().form.patchValue({ startDate: '2026-11-24', endDate: '2026-12-08', periodRateReais: '600,00' });
    await settle();
    expect(find('create-bar-periods')?.textContent).toBe('2 semanas');
    expect(find('create-bar-total')?.textContent?.replace(/\s/g, ' ')).toBe('R$ 1.200,00');
  });

  it('sem a chave não há barra nova nem folha nova, e criado vai direto ao aluguel', async () => {
    await open(false);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(find('create-bar')).toBeNull();
    page().create();
    await settle();
    page().confirmCreate();
    await settle();
    expect(find('created-sheet')).toBeNull();
    expect(go).toHaveBeenCalledWith(['/alugueis', 'ren-1']);
  });

  it('criado: a folha diz quem retira qual carro e só "Abrir o aluguel" navega', async () => {
    await open(true);
    const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page().create();
    await settle();
    page().confirmCreate();
    await settle();
    const text = find('created-sheet')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).toContain('Joana retira o TST');
    expect(text).toContain('A cobrança sai sozinha');
    expect(text).toContain('R$ 600,00, a partir de 24/11');
    expect(go).not.toHaveBeenCalled();
    button('Abrir o aluguel').click();
    expect(go).toHaveBeenCalledExactlyOnceWith(['/alugueis', 'ren-1']);
  });

  it('cobrança que não saiu no Asaas é dita na folha', async () => {
    answer = () => of({ id: 'ren-1', chargeSync: { failed: 1 } });
    await open(true);
    page().create();
    await settle();
    page().confirmCreate();
    await settle();
    expect(find('created-sheet')?.textContent).toContain('1 cobrança não saiu');
    expect(find('created-sheet')?.textContent).not.toContain('sai sozinha');
  });

  it('a internet cai ao criar: nada se perde, e tentar de novo confere antes de um segundo POST', async () => {
    await open(true);
    const notes = TestBed.inject(NotificationService);
    answer = () => {
      notes.error('Sem conexão com o servidor.');
      return OFFLINE();
    };
    page().create();
    await settle();
    page().confirmCreate();
    await settle();
    expect(find('offline-sheet')?.textContent).toContain('Não deu para confirmar se o aluguel foi criado');
    expect(page().form.getRawValue().periodRateReais).toBe('600,00');
    // A folha já diz: o aviso solto de "sem conexão" não cobre os botões dela.
    expect(notes.notifications()).toEqual([]);
    button('Tentar agora').click();
    await settle();
    expect(rentals.preflight).toHaveBeenCalledTimes(2);
    expect(rentals.create).toHaveBeenCalledTimes(1);
    expect(find('confirm-sheet')).not.toBeNull();
  });

  it('a internet cai ao conferir: diz que nada foi criado', async () => {
    preflight = OFFLINE;
    await open(true);
    page().create();
    await settle();
    expect(find('offline-sheet')?.textContent).toContain('Nada foi criado');
    expect(rentals.create).not.toHaveBeenCalled();
  });
});
