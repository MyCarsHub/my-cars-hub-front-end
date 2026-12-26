import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

import { FineDetail } from './fine-detail';
import { FinesService } from '../../services/fines.service';
import { VehiclesService } from '../../services/vehicles.service';
import { DriverService } from '../../services/driver.service';
import { NotificationService } from '../../services/notification.service';
import { ApiErrorService } from '../../services/api-error.service';
import type { Fine } from '../../types/fine.types';
import { everyTestAsOwner } from '../../services/staff-access.testing';

// The worker is reused: a lazy import still open at the end breaks that file for the next specs.
afterAll(() => vi.dynamicImportSettled());

everyTestAsOwner();

/**
 * FEAT-0596 — o detalhe da multa mostra a origem (campos do provedor, só leitura) e o
 * card "Ligada a": veículo, aluguel e motorista abrem as próprias telas; "Cobrar do
 * motorista" segue a decisão de quem assume (FEAT-0658).
 */
const AUTO: Fine = {
  id: 'fine-1',
  createdDate: '2026-12-02T08:00:00',
  modifyDate: null,
  companyId: 'co-1',
  vehicleId: 'veh-1',
  driverId: 'drv-1',
  infractionCode: null,
  description: 'Excesso de velocidade até 20%',
  infractionDate: '2026-12-02T14:37:00',
  location: 'Rod. Castello Branco, km 32',
  amountCents: 13_016,
  points: 4,
  severity: 'MEDIA',
  dueDate: null,
  status: 'PENDING',
  paidDate: null,
  notes: null,
  source: 'DIRECTD',
  autoNumber: 'S012345678',
  issuingAgency: 'DER-SP',
  externalStatus: 'Em aberto',
  lastSyncedAt: '2026-12-17T06:10:00',
  rentalId: 'rent-1',
  rental: { id: 'rent-1', driverId: 'drv-1', status: 'ACTIVE', startDate: '2026-11-28', endDate: '2026-12-12' },
};

const MANUAL: Fine = {
  ...AUTO,
  driverId: null,
  source: 'MANUAL',
  autoNumber: null,
  issuingAgency: null,
  externalStatus: null,
  lastSyncedAt: null,
  rentalId: null,
  rental: null,
};

async function mount(fine: Fine) {
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [FineDetail],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      ApiErrorService,
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => fine.id } } } },
      {
        provide: FinesService,
        useValue: { getOne: vi.fn().mockReturnValue(of(fine)), pay: vi.fn(), remove: vi.fn() },
      },
      {
        provide: VehiclesService,
        useValue: {
          getOne: vi.fn().mockReturnValue(
            of({ id: 'veh-1', plate: 'RTA2C81', brand: 'chevrolet', model: 'onix 1.0' }),
          ),
        },
      },
      {
        provide: DriverService,
        useValue: { getOne: vi.fn().mockReturnValue(of({ id: 'drv-1', name: 'carlos souza' })) },
      },
      {
        provide: NotificationService,
        useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(FineDetail);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('FineDetail — Origem e Resumo (FEAT-0596, redesenho 15/12)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('multa da consulta: origem com auto, órgão, situação e datas, sem campo editável', async () => {
    const el = await mount(AUTO);
    const origin = el.querySelector('[data-fine-origin-card]') as HTMLElement;
    const text = origin.textContent ?? '';
    expect(text).toContain('Busca de multas');
    expect(text).toContain('02/12/2026 · sistema nacional');
    expect(text).toContain('S012345678');
    expect(text).toContain('DER-SP');
    expect(text).toContain('17/12/2026 · 06:10');
    expect(origin.querySelector('input, select, textarea')).toBeNull();
  });

  it('multa manual: a origem diz só "Cadastro manual"', async () => {
    const el = await mount(MANUAL);
    const origin = el.querySelector('[data-fine-origin-card]') as HTMLElement;
    expect(origin.textContent).toContain('Cadastro manual');
    expect(origin.textContent).not.toContain('Auto de infração');
  });

  it('Resumo: veículo, aluguel da data e motorista são links para as próprias telas', async () => {
    const el = await mount(AUTO);
    const vehicle = el.querySelector('a[data-link="vehicle"]') as HTMLAnchorElement;
    const rental = el.querySelector('a[data-link="rental"]') as HTMLAnchorElement;
    const driver = el.querySelector('a[data-link="driver"]') as HTMLAnchorElement;
    expect(vehicle.getAttribute('href')).toBe('/veiculos/veh-1');
    expect(vehicle.textContent).toContain('RTA-2C81');
    expect(rental.getAttribute('href')).toBe('/alugueis/rent-1');
    expect(rental.textContent).toContain('Aluguel de 28/11 a 12/12');
    expect(driver.getAttribute('href')).toBe('/motoristas/drv-1');
    expect(driver.textContent).toContain('Carlos Souza');
  });

  it('sem aluguel nem motorista: texto sem link', async () => {
    const el = await mount(MANUAL);
    expect(el.querySelector('a[data-link="rental"]')).toBeNull();
    expect(el.querySelector('[data-link="rental-none"]')?.textContent).toContain('Sem aluguel ligado');
    expect(el.querySelector('[data-link="driver-none"]')?.textContent).toContain('Não informado');
  });

  it('quem paga ainda a decidir: o Próximo passo pede a decisão, sem cobrar', async () => {
    const el = await mount({ ...AUTO, responsibilityPending: true });
    const next = el.querySelector('[data-next-action]') as HTMLButtonElement;
    expect(next.getAttribute('data-next-action')).toBe('decide');
    expect(next.textContent).toContain('Decidir quem paga');
    expect(el.querySelector('[data-next-action="charge"]')).toBeNull();
    expect(el.querySelector('[data-kpi="who-pays"]')?.textContent).toContain('A decidir');
  });

  it('a locadora assumiu: o Próximo passo é pagar, e o cartão diz quem paga', async () => {
    const el = await mount(AUTO);
    expect(el.querySelector('[data-next-action]')?.getAttribute('data-next-action')).toBe('pay');
    expect(el.querySelector('[data-kpi="who-pays"]')?.textContent).toContain('Locadora');
  });
});
