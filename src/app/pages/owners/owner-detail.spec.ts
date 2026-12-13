import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiErrorService } from '../../services/api-error.service';
import { NotificationService } from '../../services/notification.service';
import { OwnersService } from '../../services/owners.service';
import { OwnerDetail as Detail, OwnerPayoutRow } from '../../types/owner.types';
import { todayInBusinessTz } from '../../utils/business-clock';
import { OwnerDetail } from './owner-detail';

const MONTH = todayInBusinessTz().slice(0, 7);

const DETAIL: Detail = {
  owner: {
    id: 'o1',
    createdDate: '2026-03-02T10:00:00',
    fullName: 'Antônio Ribeiro',
    cpfMasked: '***.123.456-**',
    cnpjMasked: null,
    phone: '11984123377',
    email: null,
    pixKeyMasked: 'a***@exemplo.com',
    feeType: 'PERCENT',
    feeValue: 1500,
    consentAt: '2026-03-02T10:00:00',
    vehicleCount: 2,
    complete: true,
  },
  vehicles: [
    { id: 'v1', plate: 'RTA4E12', brand: 'Chevrolet', model: 'Onix', yearModel: 2022, status: 'RENTED' },
    { id: 'v2', plate: 'QWE1A23', brand: 'Fiat', model: 'Argo', yearModel: 2021, status: 'AVAILABLE' },
  ],
};

const HISTORY: OwnerPayoutRow[] = [
  { ownerId: 'o1', ownerName: 'Antônio Ribeiro', month: MONTH, carCount: 2, totalCents: 486577, status: 'PENDING', paidAt: null },
];

describe('OwnerDetail', () => {
  let remove: ReturnType<typeof vi.fn>;

  function setup(detail: Detail = DETAIL) {
    TestBed.resetTestingModule();
    remove = vi.fn().mockReturnValue(of(void 0));
    TestBed.configureTestingModule({
      imports: [OwnerDetail],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ApiErrorService,
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'o1' }) } } },
        {
          provide: OwnersService,
          useValue: { get: () => of(detail), history: () => of(HISTORY), remove },
        },
        { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OwnerDetail);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => TestBed.resetTestingModule());

  it('mostra o que falta repassar no mês, os dados mascarados e os carros', () => {
    const { el } = setup();
    expect(text(el.querySelector('[data-owner-pending]'))).toBe('R$ 4.865,77');
    expect(text(el)).toContain('CPF ***.123.456-**');
    expect(text(el)).toContain('a***@exemplo.com');
    expect(text(el)).toContain('15% do aluguel');
    expect(text(el)).toContain('Carros dele (2)');
    expect(text(el)).toContain('Alugado');
    expect(text(el)).toContain('Disponível');
    expect(el.querySelectorAll('[data-owner-month]').length).toBe(1);
  });

  it('não deixa excluir quem ainda tem carros', () => {
    const { el } = setup();
    expect(text(el)).toContain('Tire os carros deste proprietário antes de excluir.');
  });
});
