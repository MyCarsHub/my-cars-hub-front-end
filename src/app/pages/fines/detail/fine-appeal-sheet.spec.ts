import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FineDetail } from '../fine-detail';
import { FinesService } from '../../../services/fines.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { DriverService } from '../../../services/driver.service';
import { NotificationService } from '../../../services/notification.service';
import { ApiErrorService } from '../../../services/api-error.service';
import type { Fine } from '../../../types/fine.types';
import { appealPayload } from './fine-appeal-sheet';

/**
 * Redesenho (canvas MultRedRecorrer + MultRedDetalhe): só o ⋮ no topo, com Editar, Recorrer,
 * Marcar como paga e Excluir por último; Recorrer grava a multa como Recorrida.
 */
const FINE: Fine = {
  id: 'fine-1',
  createdDate: '2026-12-04T08:00:00',
  modifyDate: null,
  companyId: 'co-1',
  vehicleId: 'veh-1',
  driverId: null,
  infractionCode: '605-01',
  description: 'Avançar sinal vermelho',
  infractionDate: '2026-12-03T18:42:00',
  location: 'Av. Brigadeiro Faria Lima, 2.100',
  amountCents: 29_347,
  points: 7,
  severity: 'GRAVISSIMA',
  dueDate: '2026-12-22',
  status: 'PENDING',
  paidDate: null,
  notes: null,
  paidBy: 'COMPANY',
  responsibilityPending: false,
};

async function mount(update: ReturnType<typeof vi.fn>) {
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [FineDetail],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      ApiErrorService,
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => FINE.id } } } },
      {
        provide: FinesService,
        useValue: { getOne: vi.fn().mockReturnValue(of(FINE)), update, pay: vi.fn(), remove: vi.fn() },
      },
      {
        provide: VehiclesService,
        useValue: { getOne: vi.fn().mockReturnValue(of({ id: 'veh-1', plate: 'RTA2C81', brand: 'chevrolet', model: 'onix' })) },
      },
      { provide: DriverService, useValue: { getOne: vi.fn() } },
      { provide: NotificationService, useValue: { error: vi.fn(), warning: vi.fn(), info: vi.fn(), success: vi.fn() } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(FineDetail);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const click = async (selector: string) => {
    (el.querySelector(selector) as HTMLElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  /** O ⋮ só põe as ações na página quando abre. */
  const openMenu = () => click('app-actions-menu button[aria-haspopup="menu"]');
  return { fixture, el, click, openMenu };
}

describe('FineDetail — topo e Recorrer (redesenho 15/12)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('topo: voltar para Multas, título da infração com UM chip e o ⋮ com as quatro ações, Excluir por último', async () => {
    const { el, openMenu } = await mount(vi.fn());
    await openMenu();
    expect(el.querySelector('a[data-back]')?.getAttribute('href')).toBe('/multas');
    expect(el.querySelector('h1')?.textContent).toContain('Avançar sinal vermelho');
    expect(el.querySelectorAll('[data-fine-status]').length).toBe(1);
    expect(el.querySelector('[data-fine-status]')?.textContent).toContain('Em aberto');
    expect(el.querySelector('app-detail-actions')).toBeNull();
    const items = Array.from(el.querySelectorAll('app-actions-menu')[0].querySelectorAll('[role="menuitem"]')).map(
      (i) => i.getAttribute('data-menu'),
    );
    expect(items).toEqual(['edit', 'appeal', 'pay', 'delete']);
  });

  it('cartões: valor laranja com o vencimento, quem paga e pontos', async () => {
    const { el } = await mount(vi.fn());
    expect(el.querySelector('[data-kpi="amount"]')?.textContent).toContain('vence 22/12');
    expect(el.querySelector('[data-kpi="who-pays"]')?.textContent).toContain('Locadora');
    expect(el.querySelector('[data-kpi="points"]')?.textContent).toContain('gravíssima');
  });

  it('Recorrer grava a multa como Recorrida, sem mexer em quem paga nem no aluguel', async () => {
    const updated = { ...FINE, status: 'CONTESTED' as const };
    const update = vi.fn().mockReturnValue(of(updated));
    const { el, click, openMenu } = await mount(update);
    await openMenu();
    await click('[data-menu="appeal"]');
    expect(el.textContent).toContain('Registrar recurso');
    expect(el.querySelector('[data-fine-subject]')?.textContent).toContain('RTA-2C81');
    await click('[data-action="confirm-appeal"]');
    expect(update).toHaveBeenCalledWith('fine-1', appealPayload(FINE));
    const payload = update.mock.calls[0][1];
    expect(payload.status).toBe('CONTESTED');
    expect('paidBy' in payload).toBe(false);
    expect('rentalId' in payload).toBe(false);
    expect(el.querySelector('[data-step="appeal"]')?.getAttribute('data-state')).toBe('current');
  });

  it('Recorrer com erro: a mensagem fica na folha', async () => {
    const update = vi
      .fn()
      .mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'Multa paga não pode ser recorrida.' } })));
    const { el, click, openMenu } = await mount(update);
    await openMenu();
    await click('[data-menu="appeal"]');
    await click('[data-action="confirm-appeal"]');
    expect(el.querySelector('[role="dialog"]')?.textContent).toContain('Multa paga não pode ser recorrida.');
  });
});
