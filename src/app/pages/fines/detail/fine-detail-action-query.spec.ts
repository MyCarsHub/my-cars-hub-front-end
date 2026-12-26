import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FINE_CHARGE_EXISTS, FineDetail } from '../fine-detail';
import { FINE_DETAIL_ACTION_QUERY } from '../fine-row';
import { FinesService } from '../../../services/fines.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { DriverService } from '../../../services/driver.service';
import { OwnersService } from '../../../services/owners.service';
import { NotificationService } from '../../../services/notification.service';
import { ApiErrorService } from '../../../services/api-error.service';
import type { Fine } from '../../../types/fine.types';
import { everyTestAsOwner } from '../../../services/staff-access.testing';

everyTestAsOwner();

/**
 * A lista abre o detalhe já na ação (`?acao=cobrar` / `?acao=paga`, FINE_DETAIL_ACTION_QUERY):
 * o detalhe abre a folha certa e tira o parâmetro da URL sem criar entrada no histórico.
 */
const FINE: Fine = {
  id: 'fine-1',
  createdDate: '2026-12-04T08:00:00',
  modifyDate: null,
  companyId: 'co-1',
  vehicleId: 'veh-1',
  driverId: 'drv-1',
  infractionCode: null,
  description: 'Avançar sinal vermelho',
  infractionDate: '2026-12-03T18:42:00',
  location: null,
  amountCents: 29_347,
  points: 7,
  severity: 'GRAVISSIMA',
  dueDate: '2026-12-22',
  status: 'PENDING',
  paidDate: null,
  notes: null,
  rentalId: 'rent-1',
  rental: { id: 'rent-1', driverId: 'drv-1', status: 'ACTIVE', startDate: '2026-12-01', endDate: '2026-12-31' },
  paidBy: 'DRIVER',
  responsibilityPending: false,
  driverCharge: null,
};

async function mount(acao: string | null, fine: Fine = FINE) {
  TestBed.resetTestingModule();
  const notices = { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() };
  await TestBed.configureTestingModule({
    imports: [FineDetail],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      ApiErrorService,
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: { get: () => fine.id },
            queryParamMap: { get: (k: string) => (k === FINE_DETAIL_ACTION_QUERY.param ? acao : null) },
          },
        },
      },
      { provide: FinesService, useValue: { getOne: vi.fn().mockReturnValue(of(fine)), pay: vi.fn(), remove: vi.fn() } },
      {
        provide: VehiclesService,
        useValue: { getOne: vi.fn().mockReturnValue(of({ id: 'veh-1', plate: 'RTA2C81', brand: 'chevrolet', model: 'onix', ownerId: null })) },
      },
      { provide: DriverService, useValue: { getOne: vi.fn().mockReturnValue(of({ id: 'drv-1', name: 'carlos menezes' })) } },
      { provide: OwnersService, useValue: { get: vi.fn() } },
      { provide: NotificationService, useValue: notices },
    ],
  }).compileComponents();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(FineDetail);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { el: fixture.nativeElement as HTMLElement, navigate, notices };
}

function clearedTheParam(navigate: ReturnType<typeof vi.fn>): void {
  expect(navigate).toHaveBeenCalledWith(
    [],
    expect.objectContaining({
      queryParams: { [FINE_DETAIL_ACTION_QUERY.param]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    }),
  );
}

describe('FineDetail — ?acao= vinda da lista', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('cobrar: abre a cobrança ao motorista e limpa o parâmetro', async () => {
    const { el, navigate } = await mount(FINE_DETAIL_ACTION_QUERY.charge);
    expect(el.textContent).toContain('Gerar cobrança para o motorista?');
    expect(el.querySelector('#fine-charge-amount')).not.toBeNull();
    clearedTheParam(navigate);
  });

  it('cobrar numa multa que já tem cobrança viva: avisa, não abre outra, e limpa', async () => {
    const charge = { id: 'adj-1', status: 'PENDING', amountCents: 29_347, dueDate: '2026-12-20' };
    const { el, navigate, notices } = await mount(FINE_DETAIL_ACTION_QUERY.charge, { ...FINE, driverCharge: charge });
    expect(notices.info).toHaveBeenCalledWith(FINE_CHARGE_EXISTS);
    expect(FINE_CHARGE_EXISTS).toBe('Já existe uma cobrança para esta multa.');
    expect(el.querySelector('#fine-charge-amount')).toBeNull();
    expect(el.querySelector('[data-responsibility-options]')).toBeNull();
    clearedTheParam(navigate);
  });

  it('cobrar com quem paga a decidir: abre a escolha de quem paga', async () => {
    const { el } = await mount(FINE_DETAIL_ACTION_QUERY.charge, { ...FINE, responsibilityPending: true });
    expect(el.textContent).toContain('Quem paga esta multa?');
    expect(el.querySelector('[data-responsibility-options]')).not.toBeNull();
  });

  it('paga: abre "Marcar multa como paga" e limpa o parâmetro', async () => {
    const { el, navigate } = await mount(FINE_DETAIL_ACTION_QUERY.paid);
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain('Marcar multa como paga');
    clearedTheParam(navigate);
  });

  it('paga numa multa já paga: não abre nada, só limpa', async () => {
    const { el, navigate } = await mount(FINE_DETAIL_ACTION_QUERY.paid, { ...FINE, status: 'PAID', paidDate: '2026-12-10' });
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    clearedTheParam(navigate);
  });

  it('sem parâmetro: nada abre e a URL não muda', async () => {
    const { el, navigate } = await mount(null);
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });
});
