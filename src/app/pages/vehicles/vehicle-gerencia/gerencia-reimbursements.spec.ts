import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NEVER, Observable, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../../services/api-error.service';
import { NotificationService } from '../../../services/notification.service';
import { OwnerReimbursementsService } from '../../../services/owner-reimbursements.service';
import { VehiclesService } from '../../../services/vehicles.service';
import { Reimbursement } from '../../../types/owner-period.types';
import { GerenciaReimbursements } from './gerencia-reimbursements';

const rb = (id: string, amountCents: number): Reimbursement => ({
  id,
  vehicleId: 'v1',
  rentalId: null,
  driverId: null,
  kind: 'TOLL',
  occurredAt: '2026-12-09T14:32:00',
  description: 'Pedágio',
  plaza: null,
  provider: null,
  amountCents,
  hasAttachment: false,
  createdDate: null,
  settled: false,
});

function setup(list: Reimbursement[], read: Observable<Reimbursement[]> = of(list)) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [GerenciaReimbursements],
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      ApiErrorService,
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'v1' }) } } },
      {
        provide: VehiclesService,
        useValue: { getOne: () => of({ id: 'v1', plate: 'ABC1D23', brand: 'Fiat', model: 'Argo', ownerId: 'o1' }) },
      },
      { provide: OwnerReimbursementsService, useValue: { list: () => read } },
      { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(GerenciaReimbursements);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('GerenciaReimbursements', () => {
  it('o cabeçalho conta os reembolsos e não soma dinheiro na tela', () => {
    const el = setup([rb('a', 1240), rb('b', 3040), rb('c', 500)]);
    const header = text(el.querySelector('[data-rb-total]'));
    expect(header).toBe('3 reembolsos');
    expect(header).not.toContain('R$');
  });

  it('um reembolso no singular', () => {
    expect(text(setup([rb('a', 1240)]).querySelector('[data-rb-total]'))).toBe('1 reembolso');
  });

  it('o esqueleto de carregamento para com movimento reduzido', () => {
    const el = setup([], NEVER);
    const pulse = el.querySelector('.animate-pulse');
    expect(pulse?.getAttribute('class')).toContain('motion-reduce:animate-none');
  });
});
